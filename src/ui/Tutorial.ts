import { readingTime } from './Notices';
import { SaveStore } from './SaveStore';

export type TutorialEvent = 'look' | 'pack' | 'ready' | 'place' | 'answer' | 'move' | 'soil' | 'kicknet' | 'plant:speckled_alder' | 'riffle' | 'journal' | 'sleep';

interface Step {
  title: string;
  body: string;
  /** Event that completes the step; steps without one turn over by themselves once read, or with Enter. */
  until?: TutorialEvent;
  /** What is left on screen once the step has been read. */
  cue?: string;
  /** From this step on, the question in hand is worth showing in full. */
  asks?: boolean;
}

const STORY_STEPS: Step[] = [
  {
    title: 'A borrowed notebook',
    body: 'The field station is yours for a year. The last naturalist here, Maren Thorne, left a field book with most of its pages missing. Nobody remembers this valley as it was. The land does.',
  },
  {
    title: 'Go and look',
    body: 'Click to look around. <b>WASD</b> to walk, <b>Shift</b> to stride, <b>C</b> to crouch. Head down toward the sound of water.',
    until: 'move',
    cue: '<b>WASD</b> to walk, down toward the water',
  },
  {
    title: 'Look closely',
    body: 'Walk up to a tree or a flower. Hold <b>V</b> (or the right mouse button) with the dot on it until the ring fills. What you recognise goes into your field book. Animals take longer: watch one until you have noted enough to say what it is.',
    until: 'look',
    cue: 'Hold <b>V</b> on a tree or a flower',
  },
  {
    title: 'Your pack',
    body: 'Press <b>B</b> for your pack. Everything you carry is in it: point at a thing to see what it is for, and click to take it out. The letter or number on each is its own key, for when you know it. The empty loops will fill.',
    until: 'pack',
    cue: '<b>B</b> opens your pack',
  },
  {
    title: 'Ask the water',
    body: 'Take the <b>kick-net</b> out of your pack, or press <b>2</b>. Aim at the brook and press <b>E</b>. What lives in the water tells you how the water is, and the thermometer on the frame tells you how warm.',
    until: 'kicknet',
    cue: 'Kick-net <b>2</b>, then <b>E</b> at the brook',
  },
  {
    title: 'Ask the land',
    body: 'Something shaded this brook once. Look closely at the odd things along its banks. The question you are working on stands above, with what there is still to do. When it has folded away, <b>Enter</b> opens it again.',
    until: 'ready',
    cue: 'Look closely at whatever is odd along the banks',
    asks: true,
  },
  {
    title: 'Make your case',
    body: 'When you have enough clues, press <b>Tab</b> to open your field book. The question is on its first page. Choose what you think happened and pin the evidence that supports it. You can be wrong; you will learn why.',
    until: 'answer',
    cue: '<b>Tab</b>, then the question, when you have enough clues',
  },
  {
    title: 'One place leads to the next',
    body: 'What you find out at one place gives you what you need for another. There is a <b>soil corer</b> in your pack now, on key 3, and there is ground at the old farm worth using it on. You may come to a story you cannot read yet. Leave it. You will be back with the right tool.',
  },
  {
    title: 'Let time pass',
    body: 'Some things only show themselves at dusk, in the rain, or for nine days in May. By the campfire: <b>R</b> sleeps until dawn, <b>T</b> waits for evening, <b>Y</b> rests five days. To wake somewhere else, press <b>K</b> to pitch your tent.',
  },
  {
    title: 'The valley is open',
    body: 'There is a compass in your pack: press <b>N</b>. <b>Q</b> and <b>E</b> turn its ring. Put the N on the red end, and the letter at the arrow is the way you face. The map is on <b>M</b>. It will not tell you where you are, but you can write on it, and your field book copies what you write. The rest is in the written directions, the sun and the shape of the land. Go slowly near animals; crouching helps. And when you are ready, mend the brook: it is what she would have wanted.',
  },
];

const STEPS: Step[] = [
  {
    title: 'The valley',
    body: 'Below camp, a silted stream winds through cleared meadow. It runs too warm and too cloudy for anything but midge larvae. Your work is to bring it back to life.',
  },
  {
    title: 'Walk the banks',
    body: 'Click to look around. <b>WASD</b> to walk, <b>Shift</b> to stride, <b>C</b> to crouch. Head down toward the sound of water.',
    until: 'move',
    cue: '<b>WASD</b> to walk, down toward the water',
  },
  {
    title: 'Your pack',
    body: 'Press <b>B</b> for your pack. Everything you carry is in it: point at a thing to see what it is for, and click to take it out. The letter or number on each is its own key.',
    until: 'pack',
    cue: '<b>B</b> opens your pack',
  },
  {
    title: 'Read the soil',
    body: 'Take the <b>soil corer</b> (key 3), aim at the ground and press <b>E</b> or click.',
    until: 'soil',
    cue: 'Soil corer <b>3</b>, then <b>E</b> at the ground',
  },
  {
    title: 'Sample the stream',
    body: 'Take the <b>kick-net</b> (2), aim at the water and sweep it. Blood-red midge larvae mean degraded water.',
    until: 'kicknet',
    cue: 'Kick-net <b>2</b>, then <b>E</b> at the stream',
  },
  {
    title: 'Shade the channel',
    body: 'Take the <b>planting kit</b> (4). It lies open in front of you: choose <b>Speckled Alder</b>, then plant it with <b>E</b> on the bank right beside the water.',
    until: 'plant:speckled_alder',
    cue: 'Planting kit <b>4</b>: plant speckled alder on the bank',
  },
  {
    title: 'Give the water a voice',
    body: 'Press <b>Q</b> to lay the kit out again, choose the <b>river cobbles</b>, and stack them in the channel. Tumbling over stone, the water picks up oxygen.',
    until: 'riffle',
    cue: 'Planting kit <b>4</b>, <b>Q</b> for cobbles, stacked in the channel',
  },
  {
    title: 'Your field book',
    body: 'Press <b>J</b> for the brook’s page: what it needs, how it is, and what lives in it. <b>Tab</b> opens the book where you left it, <b>F</b> at the ground you stand on. <b>O</b> paints the readings on the land, and with the map open at the brook, on the map.',
    until: 'journal',
    cue: '<b>J</b> opens the brook’s page',
  },
  {
    title: 'Let time work',
    body: 'Days pass as you explore, about eight minutes each. Back at camp, press <b>R</b> by the fire to sleep until dawn. Farther out, <b>K</b> pitches your tent.',
    until: 'sleep',
    cue: '<b>R</b> by the campfire sleeps until dawn',
  },
  {
    title: 'Listen',
    body: 'The valley tells you how it is doing. Birdsong thickens as the stream heals; storms, knotweed and beavers will test you. Good luck.',
  },
];

/** Seconds a finished reader is given before a step folds to its cue, or turns over. */
const LINGER = 5;

/** The opening lessons, one at a time in the margin. Each folds to a short cue once read, and steps aside for anything else. */
export class Tutorial {
  private readonly root: HTMLElement;
  private index = -1;
  private steps = STEPS;
  private readonly done = new Set<string>();
  private left = 0;
  /** The current step has not been written on the page yet. */
  private due = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'tutorial hidden';
    parent.appendChild(this.root);
  }

  get active(): boolean {
    return this.index >= 0;
  }

  /** Whether the question in hand should keep to its title: the player is still learning to look, or has a lesson to read. */
  get hushes(): boolean {
    if (!this.active) return false;
    const asks = this.steps.findIndex((s) => s.asks);
    if (asks < 0 || this.index < asks) return true;
    return this.index > asks && !this.root.classList.contains('slim');
  }

  /** Whether the current step is about a tool. */
  get needsTools(): boolean {
    const until = this.steps[this.index]?.until;
    return until === 'soil' || until === 'kicknet' || until === 'riffle' || until === 'plant:speckled_alder';
  }

  start(story = false): void {
    this.steps = story ? STORY_STEPS : STEPS;
    this.go(0);
    this.render();
  }

  /** Takes up the lessons where an earlier sitting left them. */
  resume(story = false): void {
    const at = SaveStore.tutorialStep;
    this.steps = story ? STORY_STEPS : STEPS;
    if (SaveStore.tutorialDone || at === null || at >= this.steps.length) return;
    this.go(at);
    this.render();
  }

  notify(event: string): void {
    if (this.index < 0) return;
    this.done.add(event);
    if (this.steps[this.index].until === event) this.go(this.index + 1);
  }

  /** Turns over a step that only needs reading (bound to Enter). Returns whether it did. */
  next(): boolean {
    if (this.index < 0 || this.steps[this.index].until) return false;
    this.go(this.index + 1);
    if (this.active) this.render();
    return true;
  }

  /** Moves to a step, passing over any the player has already managed unprompted. */
  private go(to: number): void {
    let i = to;
    while (i < this.steps.length && this.done.has(this.steps[i].until ?? '')) i++;
    if (i >= this.steps.length) return this.finish();
    this.index = i;
    SaveStore.tutorialStep = i;
    this.due = true;
  }

  finish(): void {
    SaveStore.tutorialDone = true;
    this.hide();
  }

  hide(): void {
    this.index = -1;
    SaveStore.tutorialStep = null;
    this.root.classList.add('hidden');
  }

  /** @param busy the player is watching or reading something else */
  update(dt: number, busy: boolean): void {
    if (this.index < 0) return;
    this.root.classList.toggle('aside', busy);
    if (busy) return;
    if (this.due) this.render();
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left > 0) return;
    if (this.steps[this.index].until) this.root.classList.add('slim');
    else this.next();
  }

  private render(): void {
    const step = this.steps[this.index];
    this.due = false;
    this.left = readingTime(step.body) + LINGER;
    this.root.innerHTML = `<h3>${step.title}</h3><p>${step.body}</p>${step.cue ? `<p class="cue">${step.cue}</p>` : ''}${step.until ? '' : '<p class="turn"><kbd>Enter</kbd> to go on</p>'}`;
    this.root.classList.remove('hidden', 'slim');
  }
}