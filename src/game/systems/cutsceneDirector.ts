import { CameraState, NpcEntity } from '../simTypes';
import { CutsceneActorMove, DialogueLine, LandmarkMarker } from '../types';

interface ScriptedActorEntry {
  actorId: string;
  npcId: number;
  targetX: number;
  targetY: number;
  speed: number;
}

/**
 * Live-world cutscene choreographer.
 * Smoothly pans the camera to story landmarks, applies screen shake impulses,
 * and moves scripted NPCs across the world while gameplay AI is paused.
 */
export class CutsceneDirector {
  public active = false;
  public targetCamX = 0;
  public targetCamY = 0;
  private baseAnchorX = 0;
  private baseAnchorY = 0;
  private elapsed = 0;
  private nextNpcId = 900_000;
  private readonly actors = new Map<string, ScriptedActorEntry>();

  constructor(private readonly landmarks: Record<string, LandmarkMarker>) {}

  public startScene(
    defaultMarkerId: string,
    firstLine: DialogueLine | undefined,
    cam: CameraState,
    npcs: NpcEntity[]
  ): void {
    this.endScene(npcs);
    this.active = true;
    this.elapsed = 0;

    const anchor = this.landmarks[defaultMarkerId];
    this.baseAnchorX = anchor ? anchor.x : cam.x;
    this.baseAnchorY = anchor ? anchor.y : cam.y;
    this.targetCamX = this.baseAnchorX;
    this.targetCamY = this.baseAnchorY;

    if (firstLine) {
      this.applyBeat(firstLine, cam, npcs, true);
    }
  }

  public applyBeat(
    line: DialogueLine,
    cam: CameraState,
    npcs: NpcEntity[],
    snapIfFar = false
  ): void {
    if (!this.active) this.active = true;

    const lm = line.cameraTarget ? this.landmarks[line.cameraTarget] : undefined;
    const anchorX = lm ? lm.x : this.baseAnchorX;
    const anchorY = lm ? lm.y : this.baseAnchorY;
    this.baseAnchorX = anchorX;
    this.baseAnchorY = anchorY;

    const offX = line.cameraOffset?.x ?? 0;
    const offY = line.cameraOffset?.y ?? 0;
    this.targetCamX = anchorX + offX;
    this.targetCamY = anchorY + offY;

    // If starting a scene far from current camera, snap close so pan is crisp and legible
    if (snapIfFar && Math.hypot(this.targetCamX - cam.x, this.targetCamY - cam.y) > 750) {
      cam.x = this.targetCamX - 90;
      cam.y = this.targetCamY - 40;
      cam.prevX = cam.x;
      cam.prevY = cam.y;
    }

    if (line.screenShake && line.screenShake > 0) {
      cam.shake = Math.max(cam.shake, line.screenShake);
    }

    if (line.actorMoves && line.actorMoves.length > 0) {
      for (const move of line.actorMoves) {
        this.applyActorMove(move, anchorX, anchorY, npcs);
      }
    }
  }

  private applyActorMove(
    move: CutsceneActorMove,
    anchorX: number,
    anchorY: number,
    npcs: NpcEntity[]
  ): void {
    const destX = anchorX + move.toOffset.x;
    const destY = anchorY + move.toOffset.y;
    const speed = move.speed ?? 105;

    const existing = this.actors.get(move.actorId);
    if (existing) {
      const npc = npcs.find((n) => n.id === existing.npcId);
      if (npc) {
        if (move.fromOffset) {
          npc.x = anchorX + move.fromOffset.x;
          npc.y = anchorY + move.fromOffset.y;
          npc.prevX = npc.x;
          npc.prevY = npc.y;
        }
        existing.targetX = destX;
        existing.targetY = destY;
        existing.speed = speed;
        return;
      }
    }

    const startX = anchorX + (move.fromOffset?.x ?? move.toOffset.x - 48);
    const startY = anchorY + (move.fromOffset?.y ?? move.toOffset.y);
    const npcId = this.nextNpcId++;
    const role = move.role ?? 'ally';
    const npc: NpcEntity = {
      id: npcId,
      x: startX,
      y: startY,
      prevX: startX,
      prevY: startY,
      vx: 0,
      vy: 0,
      angle: Math.atan2(destY - startY, destX - startX),
      prevAngle: Math.atan2(destY - startY, destX - startX),
      hp: 100,
      maxHp: 100,
      role,
      name: move.name ?? move.actorId,
      shirtColor: move.shirtColor ?? (role === 'enemy' || role === 'boss' ? '#ff2e88' : '#00e5ff'),
      hasUmbrella: false,
      umbrellaColor: '#00e5ff',
      weapon: 'fists',
      fireCooldown: 0,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      walkCycle: 0,
      targetX: destX,
      targetY: destY,
    };
    npcs.push(npc);
    this.actors.set(move.actorId, {
      actorId: move.actorId,
      npcId,
      targetX: destX,
      targetY: destY,
      speed,
    });
  }

  public update(dt: number, cam: CameraState, npcs: NpcEntity[]): void {
    if (!this.active) return;
    this.elapsed += dt;

    // Gentle cinematic drift around the target landmark so every beat feels alive
    const driftX = Math.sin(this.elapsed * 0.55) * 18;
    const driftY = Math.cos(this.elapsed * 0.42) * 10;
    const goalX = this.targetCamX + driftX;
    const goalY = this.targetCamY + driftY;

    const blend = 1 - Math.exp(-3.4 * dt);
    cam.prevX = cam.x;
    cam.prevY = cam.y;
    cam.x += (goalX - cam.x) * blend;
    cam.y += (goalY - cam.y) * blend;

    if (cam.shake > 0) {
      cam.shake = Math.max(0, cam.shake - dt * 26);
    }

    for (const entry of this.actors.values()) {
      const npc = npcs.find((n) => n.id === entry.npcId);
      if (!npc) continue;
      npc.prevX = npc.x;
      npc.prevY = npc.y;
      npc.prevAngle = npc.angle;

      const dx = entry.targetX - npc.x;
      const dy = entry.targetY - npc.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3) {
        const step = Math.min(dist, entry.speed * dt);
        npc.vx = (dx / dist) * entry.speed;
        npc.vy = (dy / dist) * entry.speed;
        npc.x += (dx / dist) * step;
        npc.y += (dy / dist) * step;
        npc.angle = Math.atan2(dy, dx);
        npc.walkCycle = (npc.walkCycle ?? 0) + dt * (entry.speed * 0.08);
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
    }
  }

  public getActiveActorIds(): string[] {
    return Array.from(this.actors.keys());
  }

  public endScene(npcs: NpcEntity[]): void {
    if (this.actors.size > 0) {
      const idsToRemove = new Set(Array.from(this.actors.values()).map((a) => a.npcId));
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (idsToRemove.has(npcs[i].id)) {
          npcs.splice(i, 1);
        }
      }
      this.actors.clear();
    }
    this.active = false;
  }
}
