/** Re-identification by context: names are hidden, but can a coworker still tell who this is? Runs on device. */

export const CLUE_KINDS = ['role', 'schedule', 'location', 'date', 'demographic', 'event'] as const;
export type ClueKind = (typeof CLUE_KINDS)[number];
export type Risk = 'low' | 'medium' | 'high';

export interface Clue {
  text: string;
  kind: ClueKind;
  why: string;
}
export interface ContextCheck {
  risk: Risk;
  clues: Clue[];
}

export const CONTEXT_SCHEMA = {
  type: 'object',
  properties: {
    risk: { type: 'string', enum: ['low', 'medium', 'high'] },
    clues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          kind: { type: 'string', enum: CLUE_KINDS },
          why: { type: 'string' },
        },
        required: ['text', 'kind', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['risk', 'clues'],
  additionalProperties: false,
};

export const contextPrompt = (masked: string) => `Names in this workplace document were replaced with tokens like [[PERSON_1]].
Imagine a coworker at the same workplace reads it. Could they still tell who a token is, from context alone?

List each phrase that narrows a token down to one or very few real people, copied exactly from the text:
- role: a rare job title or position ("the only forklift driver", "the new payroll lead")
- schedule: a specific shift, rota or working pattern ("night shift", "works Saturdays")
- location: a specific site, team, floor or desk
- date: a date tied to something only that person did ("joined in March", "off sick since 10 March")
- demographic: age, gender, pregnancy, nationality, disability when it narrows the group
- event: an incident only that person was part of

Ignore generic phrases that fit many people ("an employee", "the team", "last week").
risk: "high" if a coworker could probably identify someone, "medium" if they could narrow it to a few people, "low" otherwise.

Example document:
"[[PERSON_1]], the only woman on the night loading crew, reported [[PERSON_2]] two days after her return from maternity leave."
Example answer:
{"risk":"high","clues":[{"text":"the only woman on the night loading crew","kind":"demographic","why":"one person matches"},{"text":"two days after her return from maternity leave","kind":"date","why":"ties the report to a known absence"}]}

Document:
"""
${masked}
"""`;

/** Parses the model's answer. Untrusted: clues that are not verbatim in the text are dropped; risk is never lowered by a bad answer. */
export function parseContext(json: string, masked: string): ContextCheck | null {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!['low', 'medium', 'high'].includes(raw?.risk) || !Array.isArray(raw?.clues)) return null;
  const clues: Clue[] = raw.clues
    .filter((c: any) => typeof c?.text === 'string' && c.text.trim() && CLUE_KINDS.includes(c.kind) && masked.includes(c.text.trim()))
    .map((c: any) => ({ text: c.text.trim(), kind: c.kind, why: typeof c.why === 'string' ? c.why : '' }));
  const risk: Risk = raw.risk;
  if (!clues.length && (raw.clues.length || risk === 'high')) return null;
  // A clue the model itself listed means the text is not "low" risk, whatever label it chose.
  return { risk: risk === 'low' && clues.length ? 'medium' : risk, clues };
}
