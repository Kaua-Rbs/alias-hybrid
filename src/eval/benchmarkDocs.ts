import type { Entity, EntityType } from '../core/types';
import type { GoldDoc } from './gateDocs';

const people = [
  'Maëlle Vautrin', "Inez O'Daire", 'Łukasz Merecki', 'Nura El Amrani', 'Tariq Senawi',
  'Bea Calderin', 'J. T. Norvek', 'Liên Vũ Nghi', 'Ari Solvek', 'Dóra Felmeri',
  'Iona Rydell', 'Matías Veraluz', 'Chen Liyun', 'Samira Naciri', 'Nils Ekvall',
  'Mira Zelenko', 'jo campelin', 'Jade Marwick', 'Ibrahim Kesari', 'Noé Bréval',
];
const companies = ['Vellum Arc Services', 'Fallow Bridge Transit', 'Orchid Vale Instruments', 'Lumen Orchard Works', 'Morrow Fen Logistics'];
const healthDetails = ['migraine with aura', 'tendonitis', 'panic attacks', 'eczema', 'a sprained wrist', 'insomnia', 'physical therapy', 'carpal tunnel syndrome'];
const streets = ['Mossglass Lane', 'Brackenmere Walk', 'Rillstone Terrace', 'Kestrelbank Road', 'Tansywick Close'];
type Label = (type: EntityType, value: string) => string;
type Fields = { person: string; witness: string; org: string; email: string; phone: string; id: string; address: string; health: string };

const templates: Record<string, (label: Label, fields: Fields) => string> = {
  complaint: (g, f) => `From: ${g('PERSON', f.person)} <${g('EMAIL', f.email)}>
Subject: Missing safety records

At ${g('ORG', f.org)}, the supervisor asked me to replace a dated checklist before the audit. ${g('PERSON', f.witness)} was still at the desk and may remember the conversation. The original may still be attached to ticket ${g('ID_NUMBER', f.id)}. Please use ${g('PHONE', f.phone)} if you need to contact me after work.`,
  meeting: (g, f) => `Notes for the confidential review, 16 September.

${g('PERSON', f.person)} said ${g('PERSON', f.witness)} collected the paper rota at ${g('ADDRESS', f.address)}. Their accounts disagree on whether that happened before lunch. The maintenance log shows only a date. Send a copy of these notes to ${g('EMAIL', f.email)}. A separate return-to-work form mentions ${g('HEALTH', f.health)}.`,
  reference: (g, f) => `To the investigator reviewing the transfer:

I supervised ${g('PERSON', f.person)} at ${g('ORG', f.org)}. I can confirm that they covered a vacant role for six weeks. I did not attend the meeting described in their statement. Please have ${g('PERSON', f.witness)} verify the attendance record. My correspondence address is ${g('ADDRESS', f.address)} and my number is ${g('PHONE', f.phone)}.`,
  ticket: (g, f) => `Case ${g('ID_NUMBER', f.id)}, created at 08:45.

${g('PERSON', f.person)} cannot access the archived incident folder. Their temporary contact address is ${g('EMAIL', f.email)}. ${g('PERSON', f.witness)} said a restriction was added during the return-to-work review after ${g('HEALTH', f.health)} was reported. Ask ${g('ORG', f.org)} for the access audit. Keep the original ticket open until the investigator replies.`,
};

// Frozen synthetic hold-out set. Keep prompt tuning on GATE_DOCS.
export const BENCHMARK_DOCS: GoldDoc[] = Object.entries(templates).flatMap(([kind, format], group) =>
  Array.from({ length: 10 }, (_, variant) => {
    const i = group * 10 + variant;
    const gold: Entity[] = [];
    const label: Label = (type, text) => {
      gold.push({ type, text });
      return text;
    };
    const text = format(label, {
      person: people[i % people.length]!,
      witness: people[(i + 7 + group) % people.length]!,
      org: companies[(i + group) % companies.length]!,
      email: `case-${i + 1}@fieldnotes.example`,
      phone: `+44 7700 900${String(400 + i)}`,
      id: `INV-${6310 + i}`,
      address: `${8 + i} ${streets[(i + group) % streets.length]}, Fictionborough`,
      health: healthDetails[(i + group) % healthDetails.length]!,
    });
    return { id: `${kind}-${variant + 1}`, text, gold };
  }),
);
