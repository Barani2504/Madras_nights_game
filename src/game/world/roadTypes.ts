/**
 * roadTypes.ts — Shared pure road & vegetation geometry types decoupled from legacy map loaders.
 */

export type RoadHierarchyClass = 'arterial' | 'collector' | 'alley' | 'flyover' | 'bridge';

export interface RoadSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  name: string;
  roadClass?: RoadHierarchyClass;
  isProcedural?: boolean;
  chunkKey?: string;
}

export interface PalmTreeSpot {
  x: number;
  y: number;
  r: number;
  isProcedural?: boolean;
  chunkKey?: string;
}
