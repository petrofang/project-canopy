import './fonts.css';

/** One of each face that is painted on canvases, which do not redraw themselves when a font arrives late. */
const PAINTED = ['16px Georgia', 'italic 16px Georgia', 'bold 16px Georgia', "16px 'Field Pencil'", "16px 'Segoe Script', 'Maren'"];
/** Longest wait (ms) for them. The game can be read without. */
const PATIENCE = 6000;

/** Settles once the typefaces can be painted with, or have had long enough. */
export function fontsReady(): Promise<unknown> {
  return Promise.race([Promise.allSettled(PAINTED.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, PATIENCE))]);
}