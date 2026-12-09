import {
  AssetPreloadProgress,
  LoadedAtlas,
  tryLoadExternalAtlas,
} from './atlasLoader';
import { generateProceduralAtlas } from './proceduralAtlas';

export * from './animation';
export * from './atlasLoader';
export * from './palette';
export * from './proceduralAtlas';

let cachedAtlas: LoadedAtlas | null = null;

/**
 * Unified asset preloader:
 * 1) Tries to load real Aseprite-exported `/assets/atlas.json` + `/assets/atlas.png` (zero code change swap).
 * 2) Falls back to generating the full 32-color locked pixel-art atlas at boot.
 */
export async function preloadMarinaAssets(
  onProgress?: (progress: AssetPreloadProgress) => void
): Promise<LoadedAtlas> {
  if (cachedAtlas) {
    onProgress?.({ stage: 'Atlas ready', percent: 100 });
    return cachedAtlas;
  }

  onProgress?.({ stage: 'Checking external sprite atlas...', percent: 6 });
  const external = await tryLoadExternalAtlas('/assets/atlas.json', '/assets/atlas.png');
  if (external) {
    cachedAtlas = external;
    onProgress?.({ stage: 'External atlas loaded', percent: 100 });
    return external;
  }

  const generated = await generateProceduralAtlas(onProgress);
  cachedAtlas = generated;
  return generated;
}
