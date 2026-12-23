import type { Expedition } from '../src/nature/Expedition';

/** Argues a question of its own shape as well as the evidence in hand allows, and writes it down if it holds. */
export function argue(e: Expedition, caseId: string): void {
  const r = e.reasoning;
  const s = r.shape(caseId);
  const c = e.cases.get(caseId);
  if (!s || !c || e.cases.state(caseId).solved) return;
  const act = (name: string, ...args: string[]) => r.act(caseId, name, args.join('|'));
  const found = r.found(caseId);
  const right = c.hypotheses.find((h) => h.correct)!;
  switch (s.shape) {
    case 'predict':
      for (const [idea, expects] of Object.entries(s.expects)) for (const [test, option] of Object.entries(expects)) act('expect', idea, test, option);
      break;
    case 'order':
      for (const card of s.cards) act('lay', card.id);
      // Put any two that clash the other way about until none do.
      for (let i = 0; i < 60 && r.broken(s); i++) act('up', r.broken(s)!.first);
      act('check');
      break;
    case 'revise':
      act('first', s.tempting);
      for (const k of found) act('answer', k);
      act('now', right.id);
      break;
    case 'doubt':
      for (const x of s.signs) if (x.telling && r.telling(s).length < s.need) act('sign', x.id);
      act('say', s.sayings.find((x) => x.sound)!.id);
      break;
    case 'wait':
      for (const h of c.hypotheses) for (const k of found) if (!h.correct && !s.rivals.includes(h.id)) act('strike', h.id, k);
      act('plan', s.plans.find((p) => p.good)!.id);
      break;
    case 'join':
      for (const m of s.marks) act('link', m.id, m.from);
  }
  e.conclude(caseId);
}
