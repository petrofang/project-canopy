/** Every key the game answers to, in groups. The pause screen prints it, and the book's search finds things in it. */
export interface Control {
  keys: string;
  does: string;
  /** Other words somebody might look for it by. */
  words?: string;
}

export const CONTROLS: ReadonlyArray<{ title: string; list: readonly Control[] }> = [
  {
    title: 'Getting about',
    list: [
      { keys: 'Click', does: 'Look around with the mouse', words: 'resume capture' },
      { keys: 'W A S D', does: 'Walk; the arrow keys do too', words: 'move' },
      { keys: 'Shift', does: 'Stride', words: 'run fast' },
      { keys: 'C', does: 'Crouch, or stand up again', words: 'sneak quiet' },
    ],
  },
  {
    title: 'Looking',
    list: [
      { keys: 'V, right mouse', does: 'Hold to look closely, and write down what you see', words: 'study identify record observe' },
      { keys: 'G', does: 'Field glasses up or down; hold for a quick look. Scroll to focus', words: 'binoculars' },
      { keys: 'L', does: 'Flashlight: white, red, off', words: 'torch light night dark' },
      { keys: 'O', does: 'Paint the brook’s readings on the land, one after another', words: 'survey lens temperature oxygen turbidity ph moisture' },
    ],
  },
  {
    title: 'Your pack',
    list: [
      { keys: 'B', does: 'Open your pack: everything you carry. For a quick pick, hold it, point, and let go', words: 'backpack inventory tools bag roll' },
      { keys: '1 – 9, 0', does: 'Take up a tool, in the order you earned them' },
      { keys: 'E, left mouse', does: 'Use what is in your hands' },
      { keys: 'Q', does: 'With the planting kit: lay out the seedlings, stones, soil and spade, and choose', words: 'seedlings cobbles amendments plant tray' },
      { keys: '[, ]', does: 'With the planting kit: the next thing either way. One swipe of a trackpad does the same', words: 'wheel scroll' },
      { keys: 'Ctrl + Z', does: 'Undo your last planting or digging' },
      { keys: 'H', does: 'Hang the trail camera or take it down; elsewhere, open its album', words: 'photograph pictures strap' },
    ],
  },
  {
    title: 'The book and the map',
    list: [
      { keys: 'Tab', does: 'Field book, where you left it. While a message is showing, the page it is about', words: 'journal logbook notebook' },
      { keys: 'J', does: 'The brook’s page', words: 'stream survey health restore objectives' },
      { keys: 'F', does: 'What is known about where you stand', words: 'here soil habitat' },
      { keys: 'M', does: 'Unfold the map, or fold it. Q and E turn it, Space lowers it, O traces the brook’s readings on it', words: 'lost where paper tracing' },
      { keys: 'Enter', does: 'Put a message away, or open the question in hand' },
      { keys: 'Esc', does: 'Pause, settings and this list', words: 'menu options volume sensitivity save' },
    ],
  },
  {
    title: 'Camp and time',
    list: [
      { keys: 'K', does: 'Look for a place for your tent, and again to pitch it; beside it, pack up', words: 'camp' },
      { keys: 'R', does: 'Sleep until dawn, at camp', words: 'wait time night rest' },
      { keys: 'T', does: 'Wait for evening, at camp', words: 'dusk time' },
      { keys: 'Y', does: 'Rest five days, at camp', words: 'season time wait' },
    ],
  },
  {
    title: 'With the compass up',
    list: [
      { keys: 'N', does: 'Raise or lower it; hold, or hold right mouse, to look closer', words: 'compass north direction' },
      { keys: 'Q, E', does: 'Turn the ring. Put its N on the red end; the letter at the arrow is the way you face', words: 'twist dial bezel anticlockwise clockwise' },
      { keys: 'Scroll, [ ]', does: 'Turn the ring too' },
      { keys: 'Hold still', does: 'With the ring lined up, the bearing goes in your field book', words: 'take note bearing sight' },
      { keys: 'X', does: 'Hold to turn the declination screw, once you know what it is for' },
    ],
  },
  {
    title: 'In the field book',
    list: [
      { keys: '1 – 6', does: 'Sections' },
      { keys: 'Arrows', does: 'Move about; Enter opens' },
      { keys: 'PgUp, PgDn', does: 'Turn the page' },
      { keys: 'Backspace', does: 'Back to where you came from' },
      { keys: '/', does: 'Search the whole book' },
    ],
  },
];

export const controlsHtml = (): string =>
  `<div>${CONTROLS.map((g) => `<section><h3>${g.title}</h3><dl>${g.list.map((c) => `<dt>${c.keys.split(/(, )/).map((k) => (k === ', ' ? `<span>${k}</span>` : `<kbd>${k}</kbd>`)).join('')}</dt><dd>${c.does}</dd>`).join('')}</dl></section>`).join('')}</div>`;
