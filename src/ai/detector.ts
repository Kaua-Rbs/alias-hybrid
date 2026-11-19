import { chunk } from '../core/chunk';
import { regexDetect } from '../core/detect/regex';
import { ENTITY_TYPES, type Entity, type EntityType } from '../core/types';

/** Types the on-device model looks for. Fixed-shape identifiers are left to regex. */
export const MODEL_TYPES = ['PERSON', 'ORG', 'ADDRESS', 'HEALTH', 'ID_NUMBER'] as const satisfies readonly EntityType[];

/** JSON schema passed as the Prompt API responseConstraint, so the device model can only answer in this shape. */
export const DETECTOR_SCHEMA = {
  type: 'object',
  properties: {
    entities: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, type: { type: 'string', enum: MODEL_TYPES } },
        required: ['text', 'type'],
        additionalProperties: false,
      },
    },
  },
  required: ['entities'],
  additionalProperties: false,
};

export const detectorPrompt = (text: string) => `You find personal identifiers in a document so they can be hidden.
List every one, copying it exactly as written (same spelling and capitals). List each different spelling separately.

Types:
- PERSON: any name of a person: full names, first names alone, surnames alone, initials, nicknames. Not job titles.
- ORG: companies, employers, schools, hospitals, departments that could identify someone.
- ADDRESS: street addresses, postcodes, named buildings or sites.
- HEALTH: medical conditions, diagnoses, treatments, medication, sick leave reasons.
- ID_NUMBER: employee numbers, case numbers, passport, social security, licence plates.
Never list dates, times, durations, amounts or job titles: they are needed to understand the case.

Example document:
"Dr. Ana Reyes (staff no. E-4471) told me ana had been off with burnout since she left Northwind Ltd, 12 Mill Lane, Leeds LS1 4AB."
Example answer:
{"entities":[{"text":"Ana Reyes","type":"PERSON"},{"text":"ana","type":"PERSON"},{"text":"E-4471","type":"ID_NUMBER"},{"text":"burnout","type":"HEALTH"},{"text":"Northwind Ltd","type":"ORG"},{"text":"12 Mill Lane, Leeds LS1 4AB","type":"ADDRESS"}]}

Document:
"""
${text}
"""`;

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
/** Dates, times and amounts only ("10 March", "2am", "£400"). The prompt asks the model to skip these; it still lists some as ADDRESS. */
const NOT_AN_IDENTIFIER = new RegExp(
  `^(?:(?:on|at|in|around|about|since|from|until|by)\\s+)*(?:${DAY}\\s*,?\\s*)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?|${MONTH}|${DAY}|\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm)|\\d{1,2}[:.]\\d{2}|[£$€]\\s*\\d[\\d,.]*)(?:\\s*,?\\s*\\d{4})?$`,
  'i',
);
export const isDateOrAmount = (text: string) => NOT_AN_IDENTIFIER.test(text.trim().replace(/[.,;:!?]+$/, ''));

/**
 * Parses the model's answer. Untrusted: drops anything malformed, of an unknown type,
 * not present verbatim in the source (a hallucinated entity would mask nothing), or a non-person entity that is only a date, time or amount.
 */
export function parseEntities(json: string, source: string): Entity[] {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw?.entities)) return [];
  return raw.entities
    .filter((e: any) => typeof e?.text === 'string' && ENTITY_TYPES.includes(e.type))
    .map((e: any) => ({ text: e.text.trim(), type: e.type as EntityType }))
    .filter((e: Entity) => e.text.length > 1 && source.includes(e.text) && (e.type === 'PERSON' || !isDateOrAmount(e.text))); // "June" may be a name
}

/**
 * Full detection: regex first, then the on-device model chunk by chunk.
 * `generate` must be an ONLY_ON_DEVICE call: this function sees the raw document.
 */
export async function detect(
  text: string,
  generate: ((prompt: string) => Promise<string>) | null,
  onProgress?: (done: number, total: number) => void,
): Promise<Entity[]> {
  const found = new Map<string, Entity>();
  if (generate) {
    const chunks = chunk(text);
    for (const [i, c] of chunks.entries()) {
      for (const e of parseEntities(await generate(detectorPrompt(c)), c)) found.set(e.text, e);
      onProgress?.(i + 1, chunks.length);
    }
  }
  for (const e of regexDetect(text)) found.set(e.text, e); // regex wins on type when both find the same string
  return [...found.values()];
}
