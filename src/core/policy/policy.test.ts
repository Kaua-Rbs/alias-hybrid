import { describe, expect, it } from 'vitest';
import { decide } from './engine';
import { DEFAULT_POLICY, parsePolicy, type RouteContext } from './types';

describe('policy', () => {
  const base: RouteContext = { deviceAvailable: true, online: true, locked: false, task: 'reply', entityTypes: ['PERSON'], maskedCount: 3, tokens: 800, contextRisk: 'low' };
  const rule = (over: Partial<RouteContext>) => decide({ ...base, ...over }, DEFAULT_POLICY);
  it('fires the first matching rule', () => {
    expect(rule({ deviceAvailable: false, online: false })).toMatchObject({ ruleId: 'R0', route: 'refuse' });
    expect(rule({ deviceAvailable: false, locked: true })).toMatchObject({ ruleId: 'R0', route: 'refuse' });
    expect(rule({ deviceAvailable: false, entityTypes: ['HEALTH'] })).toMatchObject({ ruleId: 'R0', route: 'refuse' });
    expect(rule({ deviceAvailable: false })).toMatchObject({ ruleId: 'R1', route: 'reduced' });
    expect(rule({ online: false })).toMatchObject({ ruleId: 'R2', route: 'local' });
    expect(rule({ entityTypes: ['PERSON', 'HEALTH'] })).toMatchObject({ ruleId: 'R3', route: 'local' });
    expect(rule({ locked: true })).toMatchObject({ ruleId: 'R4', route: 'local' });
    expect(rule({ contextRisk: 'high', openClue: 'the only night-shift driver' })).toMatchObject({ ruleId: 'R5', route: 'local' });
    expect(rule({ contextRisk: 'high' })).toMatchObject({ ruleId: 'R8' }); // every clue generalised
    expect(decide({ ...base, contextRisk: 'high', openClue: 'x' }, { ...DEFAULT_POLICY, contextRisk: 'warn' })).toMatchObject({ ruleId: 'R8' });
    const cheap = { ...DEFAULT_POLICY, localTasks: ['summarise' as const] };
    expect(decide({ ...base, task: 'summarise' }, cheap)).toMatchObject({ ruleId: 'R6', route: 'local' });
    expect(decide({ ...base, task: 'summarise', tokens: 5000 }, cheap)).toMatchObject({ ruleId: 'R8', route: 'masked-cloud' });
    expect(rule({ task: 'summarise' })).toMatchObject({ ruleId: 'R8' }); // off by default
    expect(rule({ tokens: 99999 })).toMatchObject({ ruleId: 'R7', route: 'refuse' });
    expect(rule({ locked: true, tokens: 7000 })).toMatchObject({ ruleId: 'R4', route: 'refuse' }); // too long for the device
    expect(rule({}).reason).toContain('3 identifier(s) masked');
  });
  it('parses Remote Config defensively', () => {
    expect(parsePolicy('{{{')).toEqual(DEFAULT_POLICY);
    const p = parsePolicy('{"pack":"strict","entities":{"HEALTH":"mask","PERSON":"nonsense"},"localMaxTokens":-5}');
    expect(p.pack).toBe('strict');
    expect(p.entities.HEALTH).toBe('mask');
    expect(p.entities.PERSON).toBe('mask');
    expect(p.localMaxTokens).toBe(DEFAULT_POLICY.localMaxTokens);
  });
});
