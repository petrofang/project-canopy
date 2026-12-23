import { SaveStore } from './SaveStore';

export type TutorialEvent = 'look' | 'place' | 'answer' | 'move' | 'soil' | 'kicknet' | 'plant:speckled_alder' | 'riffle' | 'journal' | 'sleep';

interface Step {
  title: string;
  body: string;
  /** Event that completes the step; steps without one use a Next button. */
  until?: TutorialEvent;
}

const STORY_STEPS: Step[] = [
  {
    title: 'A borrowed notebook',
    body: 'The field station is yours for a year. The last naturalist here, Maren Thorne, left a logbook with most of its pages missing. Nobody remembers this valley as it was. The land does.',
  },
  {
    title: 'Go and look',
    body: 'Click to look around. <b>WASD</b> to walk, <b>Shift</b> to stride, <b>C</b> to crouch. Head down toward the sound of water.',
    until: 'move',
  },
  {
    title: 'Look closely',
    body: 'Walk up to a tree or a flower. Hold <b>V</b> (or the right mouse button) with the dot on it until the ring fills. What you recognise goes into your logbook. Animals take longer: watch one until you have noted enough to say what it is.',
    until: 'look',
  },
  {
    title: 'Ask the water',
    body: 'You carry two tools to begin with. Take the <b>kick-net</b> (key 2), aim at the brook and press <b>E</b>. What lives in the water tells you how the water is, and the thermometer on the frame tells you how warm.',
    until: 'kicknet',
  },
  {
    title: 'Ask the land',
    body: 'Something shaded this brook once. Look closely at the odd things along its banks. Your current question is at the top left, with what there is still to do here.',
  },
  {
    title: 'Make your case',
    body: 'When you have enough clues, press <b>Tab</b> to open the logbook. Under <b>Cases</b>, choose what you think happened and pin the evidence that supports it. You can be wrong; you will learn why.',
    until: 'answer',
  },
  {
    title: 'One place leads to the next',
    body: 'What you find out at one place gives you what you need for another. There is a <b>soil corer</b> on key 3 now, and there is ground at the old farm worth using it on. You may come to a story you cannot read yet. Leave it. You will be back with the right tool.',
  },
  {
    title: 'Let time pass',
    body: 'Some things only show themselves at dusk, in the rain, or for nine days in May. By the campfire: <b>R</b> sleeps until dawn, <b>T</b> waits for evening, <b>Y</b> rests five days. To wake somewhere else, press <b>K</b> to pitch your tent.',
  },
  {
    title: 'The valley is open',
    body: 'There is a compass in your pocket: press <b>N</b>. Turn its ring with the wheel until N sits on the red end, and the letter at the arrow is the way you face. The map is on <b>M</b>. It will not tell you where you are, but you can write on it, and your logbook copies what you write. The rest is in the written directions, the sun and the shape of the land. Go slowly near animals; crouching helps. And when you are ready, mend the brook: it is what she would have wanted.',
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
  },
  {
    title: 'Read the soil',
    body: 'Hold the <b>soil corer</b> (key 3), aim at the ground and press <b>E</b> or click.',
    until: 'soil',
  },
  {
    title: 'Sample the stream',
    body: 'Take the <b>kick-net</b> (2), aim at the water and sweep it. Blood-red midge larvae mean degraded water.',
    until: 'kicknet',
  },
  {
    title: 'Shade the channel',
    body: 'Take the <b>planting kit</b> (4). The mouse wheel goes through the seedlings; choose <b>Speckled Alder</b> and plant it on the bank right beside the water.',
    until: 'plant:speckled_alder',
  },
  {
    title: 'Give the water a voice',
    body: 'In the same kit, press <b>Q</b> until you have <b>river cobbles</b>, and stack them in the channel. Tumbling over stone, the water picks up oxygen.',
    until: 'riffle',
  },
  {
    title: 'Your field journal',
    body: 'Press <b>J</b> for the stream survey: objectives, readings, and what lives here. <b>M</b> unfolds the map, where the same readings can be laid over the brook. <b>Tab</b> opens your logbook. <b>O</b> toggles the survey lens.',
    until: 'journal',
  },
  {
    title: 'Let time work',
    body: 'Days pass as you explore, about eight minutes each. Back at camp, press <b>R</b> by the fire to sleep until dawn. Farther out, <b>K</b> pitches your tent.',
    until: 'sleep',
  },
  {
    title: 'Listen',
    body: 'The valley tells you how it is doing. Birdsong thickens as the stream heals; storms, knotweed and beavers will test you. Good luck.',
  },
];

export class Tutorial {
  private readonly root: HTMLElement;
  private index = -1;
  private steps = STEPS;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'tutorial hidden';
    parent.appendChild(this.root);
  }

  get active(): boolean {
    return this.index >= 0;
  }

  start(story = false): void {
    this.steps = story ? STORY_STEPS : STEPS;
    this.index = 0;
    this.render();
  }

  notify(event: string): void {
    if (this.index < 0) return;
    if (this.steps[this.index].until === event) this.advance();
  }

  /** Advances a Next-button step (also bound to Enter). */
  next(): void {
    if (this.index >= 0 && !this.steps[this.index].until) this.advance();
  }

  private advance(): void {
    this.index++;
    if (this.index >= this.steps.length) this.finish();
    else this.render();
  }

  private finish(): void {
    this.index = -1;
    SaveStore.tutorialDone = true;
    this.root.classList.add('hidden');
  }

  hide(): void {
    this.index = -1;
    this.root.classList.add('hidden');
  }

  private render(): void {
    const step = this.steps[this.index];
    const last = this.index === this.steps.length - 1;
    this.root.innerHTML = `
      <div class="tutorial-head"><span>Field notes ${this.index + 1}/${this.steps.length}</span><button class="link skip">skip</button></div>
      <h3>${step.title}</h3>
      <p>${step.body}</p>
      ${step.until ? '' : `<button class="next">${last ? 'Begin' : 'Next'} <span class="muted">(Enter)</span></button>`}`;
    this.root.classList.remove('hidden');
    this.root.querySelector('.skip')!.addEventListener('click', () => this.finish());
    this.root.querySelector('.next')?.addEventListener('click', () => this.advance());
  }
}
