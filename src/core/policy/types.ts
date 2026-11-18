import { ENTITY_TYPES, type EntityType } from '../types';

/** mask: replace with an alias before the cloud. keep: send as is. block: the whole request stays on device. */
export type EntityAction = 'mask' | 'keep' | 'block';
export const TASKS = ['summarise', 'reply', 'actions', 'ask'] as const;
export type Task = (typeof TASKS)[number];

export interface Policy {
  pack: string;
  entities: Record<EntityType, EntityAction>;
  localTasks: Task[];
  localMaxTokens: number;
  cloudMaxTokens: number;
  doubleCheck: boolean;
  /** What to do when names are hidden but context (a rare role, a shift) still points to a person. */
  contextRisk: 'warn' | 'local';
}

export const DEFAULT_POLICY: Policy = {
  pack: 'standard',
  entities: {
    PERSON: 'mask', ORG: 'mask', ADDRESS: 'mask', ID_NUMBER: 'mask', HEALTH: 'block',
    EMAIL: 'mask', PHONE: 'mask', ACCOUNT: 'mask', URL: 'mask', IP: 'mask',
  },
  localTasks: [], // privacy rules decide local routes; cost-saving local tasks are opt-in via Remote Config
  localMaxTokens: 2500,
  cloudMaxTokens: 60000,
  doubleCheck: false,
  contextRisk: 'local',
};

export type Route = 'local' | 'masked-cloud' | 'reduced' | 'refuse';

export interface RouteContext {
  deviceAvailable: boolean;
  online: boolean;
  locked: boolean; // the user pinned this document to the device
  task: Task;
  entityTypes: EntityType[]; // types found in the document
  maskedCount: number;
  tokens: number; // estimated
  contextRisk: 'low' | 'medium' | 'high' | 'unknown'; // from the on-device re-identification check
  openClue?: string; // first context clue the user has not generalised
}

export interface Decision {
  route: Route;
  ruleId: string;
  reason: string; // shown to the user as is
}

const ACTIONS = ['mask', 'keep', 'block'];

/**
 * Parses a policy from Remote Config. Untrusted input: anything missing or malformed falls back to
 * the bundled default, field by field, so a bad console edit can never loosen protection by accident.
 */
export function parsePolicy(json: string): Policy {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_POLICY;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_POLICY;
  const d = DEFAULT_POLICY;
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && v > 0 ? v : fallback);
  const entities = { ...d.entities };
  for (const t of ENTITY_TYPES) if (ACTIONS.includes(raw.entities?.[t])) entities[t] = raw.entities[t];
  return {
    pack: typeof raw.pack === 'string' ? raw.pack : d.pack,
    entities,
    localTasks: Array.isArray(raw.localTasks) ? TASKS.filter((t) => raw.localTasks.includes(t)) : d.localTasks,
    localMaxTokens: num(raw.localMaxTokens, d.localMaxTokens),
    cloudMaxTokens: num(raw.cloudMaxTokens, d.cloudMaxTokens),
    doubleCheck: typeof raw.doubleCheck === 'boolean' ? raw.doubleCheck : d.doubleCheck,
    contextRisk: raw.contextRisk === 'warn' || raw.contextRisk === 'local' ? raw.contextRisk : d.contextRisk,
  };
}
