import { SaveStore } from './SaveStore';

export type TutorialEvent = 'soil' | 'kicknet' | 'plant:speckled_alder' | 'riffle' | 'advance' | 'overlay';

interface Step {
  title: string;
  body: string;
  /** Event that completes the step; steps without one use a Next button. */
  until?: TutorialEvent;
}

const STEPS: Step[] = [
  {
    title: 'Welcome, field ecologist',
    body: 'This stream is too warm, too silty and short on oxygen. Only tolerant midge larvae survive. Your job is to bring back sensitive species within the deadlines in the Objectives panel.',
  },
  {
    title: 'Read the soil',
    body: 'Pick <b>Soil Corer + Litmus</b> (key 1) and click any meadow or bank tile to pull a core and dip a test strip.',
    until: 'soil',
  },
  {
    title: 'Sample the stream',
    body: 'Pick <b>Kick-Net Microscope</b> (key 2) and click the brown water. Red midge larvae mean the water is degraded.',
    until: 'kicknet',
  },
  {
    title: 'Shade the channel',
    body: 'Choose <b>Speckled Alder</b> and plant it on a bank tile right next to the stream. Once mature, each alder cools adjacent reaches by 2.5 °C.',
    until: 'plant:speckled_alder',
  },
  {
    title: 'Aerate the water',
    body: 'Choose <b>Place Stream Riffle</b> (key 4) and click a stream tile. Tumbling over cobbles adds oxygen downstream.',
    until: 'riffle',
  },
  {
    title: 'Let time pass',
    body: 'Your crew has <b>6 actions per day</b>. Press <b>Advance 1 Day</b> (Space) to see the ecosystem respond.',
    until: 'advance',
  },
  {
    title: 'See the invisible',
    body: 'Use the <b>map overlay</b> bar at the bottom to colour the valley by water temperature, oxygen, turbidity, pH or moisture.',
    until: 'overlay',
  },
  {
    title: 'You’re on your own',
    body: 'Watch for storms, heat waves, invasive knotweed and beavers in the Event Log. <b>Ctrl+Z</b> undoes a mistake. Your progress saves automatically. Good luck!',
  },
];

export class Tutorial {
  private readonly root: HTMLElement;
  private index = -1;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'tutorial glass hidden';
    parent.appendChild(this.root);
  }

  get active(): boolean {
    return this.index >= 0;
  }

  start(): void {
    this.index = 0;
    this.render();
  }

  notify(event: string): void {
    if (this.index < 0) return;
    if (STEPS[this.index].until === event) this.advance();
  }

  private advance(): void {
    this.index++;
    if (this.index >= STEPS.length) this.finish();
    else this.render();
  }

  private finish(): void {
    this.index = -1;
    SaveStore.tutorialDone = true;
    this.root.classList.add('hidden');
  }

  private render(): void {
    const step = STEPS[this.index];
    const last = this.index === STEPS.length - 1;
    this.root.innerHTML = `
      <div class="tutorial-head"><span class="muted small">Field briefing ${this.index + 1}/${STEPS.length}</span>
        <button class="link skip">Skip</button></div>
      <h3>${step.title}</h3>
      <p>${step.body}</p>
      ${step.until ? '<p class="muted small waiting">Waiting for you…</p>' : `<button class="next">${last ? 'Start surveying' : 'Next'}</button>`}`;
    this.root.classList.remove('hidden');
    this.root.querySelector('.skip')!.addEventListener('click', () => this.finish());
    this.root.querySelector('.next')?.addEventListener('click', () => this.advance());
  }
}
