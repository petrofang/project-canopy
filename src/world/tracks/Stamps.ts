/** Where each stamp lies in the track images painted by art/tracks.mjs, and how big it is on the ground. */
import type { StampId } from '../../nature/Gait';

/** Height value of undisturbed ground in the images; 0 is the bottom of a print. */
export const SURFACE = 0.7;
/** Softness of the packed slopes: s is stored as s / (|s| + SLOPE_SOFT). */
export const SLOPE_SOFT = 6;
/** Images are eight cells square. */
const GRID = 8;

/** Column, row, columns, rows, and width of the whole rectangle in mm. Must match STAMPS in art/tracks.mjs. */
export const STAMP_TABLE: Record<StampId, readonly [number, number, number, number, number]> = {
  deer: [0, 0, 1, 1, 124], deer_run: [1, 0, 1, 1, 195], moose: [2, 0, 1, 1, 212], bear_front: [3, 0, 1, 1, 198], red_fox: [4, 0, 1, 1, 90], fox_hind: [5, 0, 1, 1, 82],
  bobcat: [6, 0, 1, 1, 80], fisher: [7, 0, 1, 1, 128], marten: [0, 1, 1, 1, 86], mink: [1, 1, 1, 1, 56], river_otter: [2, 1, 1, 1, 116], beaver_front: [3, 1, 1, 1, 118],
  beaver_hind: [4, 1, 1, 1, 256], hare_front: [5, 1, 1, 1, 77], hare_hind: [6, 1, 1, 1, 173], raccoon_front: [7, 1, 1, 1, 112], raccoon_hind: [0, 2, 1, 1, 146],
  porcupine_front: [1, 2, 1, 1, 104], porcupine_hind: [2, 2, 1, 1, 136], squirrel_front: [3, 2, 1, 1, 38], squirrel_hind: [4, 2, 1, 1, 56], ruffed_grouse: [5, 2, 1, 1, 79],
  wild_turkey: [6, 2, 1, 1, 160], great_blue_heron: [7, 2, 1, 1, 224], raven: [0, 3, 1, 1, 142], vole: [1, 3, 1, 1, 48], roost: [2, 3, 1, 1, 440], scratch: [3, 3, 1, 1, 620],
  tunnel: [4, 3, 1, 1, 128], drag: [5, 3, 1, 1, 128], mud: [6, 3, 1, 1, 1400], bear_hind: [0, 4, 1, 2, 134], boot: [1, 4, 1, 2, 180], slide: [2, 4, 1, 2, 360], trough: [3, 4, 1, 2, 330],
  bed: [4, 4, 2, 2, 1300], scuffle: [6, 4, 2, 2, 1500], wings: [0, 6, 2, 2, 1250], scrape: [2, 6, 2, 2, 1200], sapsucker: [4, 6, 1, 2, 150], pileated: [5, 6, 1, 2, 330],
  rub: [6, 6, 1, 2, 260],
};

export interface StampInfo {
  /** u0, v0, u1, v1 with v running up the image, toward the toes. */
  uv: readonly [number, number, number, number];
  /** Width and length in metres. */
  width: number;
  length: number;
  /** Metres spanned by one cell of the image. */
  cell: number;
  strip: boolean;
}

export const STAMPS = Object.fromEntries(
  Object.entries(STAMP_TABLE).map(([id, [x, y, w, h, mm]]) => {
    const cell = mm / 1000 / w;
    return [id, { uv: [x / GRID, 1 - (y + h) / GRID, (x + w) / GRID, 1 - y / GRID], width: cell * w, length: cell * h, cell, strip: ['slide', 'trough', 'tunnel', 'drag'].includes(id) }];
  }),
) as unknown as Record<StampId, StampInfo>;

/** Share of a foot's stamp, heel to toe, that is print and not margin. Measured from art/tracks.mjs; a test keeps
 * them in step. The vole's stamp holds four feet, and this is one of them. */
export const PRINT_SHARE: Partial<Record<StampId, number>> = {
  deer: 0.600, deer_run: 0.490, moose: 0.630, bear_front: 0.565, red_fox: 0.585, fox_hind: 0.580, bobcat: 0.515, fisher: 0.590, marten: 0.555, mink: 0.455, river_otter: 0.525, beaver_front: 0.700, beaver_hind: 0.645, hare_front: 0.530, hare_hind: 0.645, raccoon_front: 0.650, raccoon_hind: 0.670, porcupine_front: 0.670, porcupine_hind: 0.675, squirrel_front: 0.595, squirrel_hind: 0.600, ruffed_grouse: 0.605, wild_turkey: 0.615, great_blue_heron: 0.695, raven: 0.690, vole: 0.25, bear_hind: 0.625,
};
