import type { Task } from '../core/policy/types';

export const TASK_LABELS: Record<Task, string> = {
  summarise: 'Investigation brief',
  reply: 'Reply to the reporter',
  actions: 'Next steps',
  ask: 'Ask a question',
};

const INSTRUCTIONS: Record<Exclude<Task, 'ask'>, string> = {
  summarise: `Write a short investigation brief with these sections:
1. Parties: who is involved and in what role.
2. Allegations: each allegation, attributed to the person who made it.
3. Facts vs claims: what is documented or confirmed, and what is only alleged.
4. Contradictions or gaps.
5. Open questions for the next interview.
Attribute every statement to its source. Do not decide who is right.`,
  reply: `Draft a short, calm reply from the investigator to the person who made the report.
Acknowledge receipt, confirm their identity will be kept confidential, explain the next step in general terms,
and do not promise any outcome. Sign it "The investigator".`,
  actions: `List the next concrete investigation steps as a numbered list: documents to secure, people to interview
and in which order, and any measures to protect the reporter from retaliation. One line each.`,
};

const NO_INVENTION = 'Use only facts in the case document. Never invent dates, case references or names; write [to confirm] where one is needed.';

/** The full task prompt. The same text goes to the device or (masked) to the cloud, so answers are comparable. */
export function taskPrompt(task: Task, document: string, question = ''): string {
  const instruction = task === 'ask' ? `Answer this question about the case: ${question}` : INSTRUCTIONS[task];
  return `You assist an independent workplace investigator.\n${instruction}\n${NO_INVENTION}\n\nCase document:\n"""\n${document}\n"""`;
}
