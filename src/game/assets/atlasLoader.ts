export interface AtlasFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Aseprite / PixiJS compatible Spritesheet JSON descriptor.
 * Dropping a real `atlas.png` + `atlas.json` exported from Aseprite matches this schema directly.
 */
export interface AtlasJsonDescriptor {
  frames: Record<
    string,
    {
      frame: AtlasFrameRect;
      rotated?: boolean;
      trimmed?: boolean;
      spriteSourceSize?: AtlasFrameRect;
      sourceSize: { w: number; h: number };
      pivot?: { x: number; y: number };
    }
  >;
  meta: {
    app: string;
    version: string;
    image: string;
    format: string;
    size: { w: number; h: number };
    scale: string;
  };
}

export interface LoadedAtlas {
  source: HTMLCanvasElement | HTMLImageElement;
  descriptor: AtlasJsonDescriptor;
  isExternal: boolean;
  frameCount: number;
}

export interface AssetPreloadProgress {
  stage: string;
  percent: number;
}

/**
 * Attempts to load an external Aseprite atlas (`imageUrl` + `jsonUrl`).
 * Returns null cleanly if no external files exist so the procedural atlas can take over with zero code changes.
 */
export async function tryLoadExternalAtlas(
  jsonUrl = '/assets/atlas.json',
  imageUrl = '/assets/atlas.png'
): Promise<LoadedAtlas | null> {
  try {
    const res = await fetch(jsonUrl, { cache: 'no-cache' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) return null;

    const descriptor = (await res.json()) as AtlasJsonDescriptor;
    if (!descriptor || typeof descriptor.frames !== 'object' || !descriptor.meta?.size) {
      return null;
    }

    const img = await loadImage(imageUrl);
    return {
      source: img,
      descriptor,
      isExternal: true,
      frameCount: Object.keys(descriptor.frames).length,
    };
  } catch {
    return null;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load atlas image at ${url}`));
    img.src = url;
  });
}
