/**
 * Pictures of everything the player carries. This file and src/ui/pack/art/ belong to the item artist; the pack only
 * calls the function below. The names are the tools' own ids, the five things always carried, and the planting kit's options.
 * The pictures are made by `node art/pack/bake.mjs`.
 */
export type CarriedId = 'fieldbook' | 'map' | 'compass' | 'flashlight' | 'tent' | (string & {});

export interface PictureOptions {
  /** Drawn width and height in CSS pixels. */
  size?: number;
  /** The flashlight's beam, for instance: 'white', 'red' or 'off'. */
  state?: string;
}

const FILES = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const file = (name: string, small = false): string | undefined => FILES[`./art/${name}${small ? '.small' : ''}.webp`];

/** Which drawing shows an id: `seed:paper_birch` is seed_paper_birch, and `cobble:` simply cobble. */
function nameOf(id: string, state?: string): string {
  const plain = id.replace(/:$/, '').replace(':', '_');
  for (const name of [`${plain}_${state ?? 'off'}`, plain]) if (file(name)) return name;
  return 'bundle';
}

/** Markup for a picture of something carried, on a transparent ground. Never empty: an unknown id gets a plain bundle. */
export function picture(id: CarriedId, { size = 64, state }: PictureOptions = {}): string {
  const name = nameOf(id, state);
  const tag = `class="pack-picture" data-item="${id}"${state ? ` data-state="${state}"` : ''}`;
  return `<img ${tag} src="${file(name)}" srcset="${file(name, true)} 96w, ${file(name)} 320w" sizes="${size}px" width="${size}" height="${size}" alt="" draggable="false" decoding="async">`;
}
