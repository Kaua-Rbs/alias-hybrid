import type { Decision, Policy, RouteContext } from './types';

/** On-device window is 9,216 tokens in + out; keep room for the prompt and the answer. */
export const DEVICE_MAX_TOKENS = 6000;

type Rule = { id: string; when: (c: RouteContext, p: Policy) => boolean; route: Decision['route']; reason: (c: RouteContext, p: Policy) => string };

const blocked = (c: RouteContext, p: Policy) => c.entityTypes.filter((t) => p.entities[t] === 'block');

/** Ordered rules: the first match wins, and its id and reason are shown in the release bar. */
export const RULES: Rule[] = [
  // A document that must stay local can never fall through to the cloud just because the device model is missing.
  { id: 'R0', route: 'refuse', when: (c, p) => !c.deviceAvailable && (!c.online || c.locked || blocked(c, p).length > 0),
    reason: (c) => c.online
      ? 'This document must stay on this device, but this browser has no on-device model.'
      : 'You are offline and this browser has no on-device model, so nothing can run.' },
  { id: 'R1', route: 'reduced', when: (c) => !c.deviceAvailable,
    reason: () => 'Pattern scan only. Review the preview for names, health details and other missed identifiers before sending.' },
  { id: 'R2', route: 'local', when: (c) => !c.online,
    reason: () => 'You are offline. Answered on device.' },
  { id: 'R3', route: 'local', when: (c, p) => blocked(c, p).length > 0,
    reason: (c, p) => `${blocked(c, p).join(', ')} information found, and the "${p.pack}" policy keeps it on device.` },
  { id: 'R4', route: 'local', when: (c) => c.locked,
    reason: () => 'You locked this document to the device.' },
  { id: 'R5', route: 'local', when: (c, p) => p.contextRisk === 'local' && c.contextRisk === 'high' && !!c.openClue,
    reason: (c) => `Names are hidden, but "${c.openClue}" can still point to a person. Kept on this device. Make the clues vaguer to use the cloud.` },
  { id: 'R6', route: 'local', when: (c, p) => p.localTasks.includes(c.task) && c.tokens <= p.localMaxTokens,
    reason: (c) => `Short "${c.task}" task: the on-device model is enough. Nothing left this device.` },
  { id: 'R7', route: 'refuse', when: (c, p) => c.tokens > p.cloudMaxTokens,
    reason: () => 'This document is too long. Split it and try again.' },
  { id: 'R8', route: 'masked-cloud', when: () => true,
    reason: (c) => `Needs cloud reasoning. ${c.maskedCount} identifier${c.maskedCount === 1 ? '' : 's'} masked first.` },
];

export function decide(ctx: RouteContext, policy: Policy): Decision {
  const rule = RULES.find((r) => r.when(ctx, policy))!; // R8 always matches
  const reason = rule.reason(ctx, policy);
  // shortcut: long documents that must stay local are refused; on-device map-reduce would lift this.
  if (rule.route === 'local' && ctx.tokens > DEVICE_MAX_TOKENS)
    return { route: 'refuse', ruleId: rule.id, reason: `${reason} But it is too long for the on-device model: split it.` };
  return { route: rule.route, ruleId: rule.id, reason };
}
