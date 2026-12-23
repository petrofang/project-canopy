/**
 * Pictures of everything the player carries. This file and src/ui/pack/art/ belong to the item artist; the pack only
 * calls the function below. The names are the tools' own ids, the five things always carried, and the planting kit's options.
 */
export type CarriedId = 'fieldbook' | 'map' | 'compass' | 'flashlight' | 'tent' | (string & {});

export interface PictureOptions {
  /** Drawn width and height in CSS pixels. */
  size?: number;
  /** The flashlight's beam, for instance: 'white', 'red' or 'off'. */
  state?: string;
}

/** Markup for a picture of something carried, on a transparent ground. Never empty: an unknown id gets a plain bundle. */
export function picture(id: CarriedId, { size = 64, state }: PictureOptions = {}): string {
  return `<span class="pack-picture" data-item="${id}"${state ? ` data-state="${state}"` : ''} style="width:${size}px;height:${size}px"></span>`;
}