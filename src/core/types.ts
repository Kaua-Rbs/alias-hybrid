export const ENTITY_TYPES = [
  'PERSON', 'ORG', 'ADDRESS', 'HEALTH', 'ID_NUMBER', // found by the on-device model
  'EMAIL', 'PHONE', 'ACCOUNT', 'URL', 'IP', // found by regex
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/** A detected identifier: the exact surface string and its type. No offsets: we match strings ourselves. */
export interface Entity {
  text: string;
  type: EntityType;
}

export const estimateTokens = (text: string) => Math.ceil(text.length / 3.5); // countTokens is unavailable in hybrid
