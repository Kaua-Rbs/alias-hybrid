import type { Entity } from '../core/types';

/** Hand-written documents with gold identifiers, for the day-1 detection gate. All people and companies are invented. */
export interface GoldDoc {
  id: string;
  text: string;
  gold: Entity[];
}
const P = (text: string): Entity => ({ text, type: 'PERSON' });
const O = (text: string): Entity => ({ text, type: 'ORG' });
const A = (text: string): Entity => ({ text, type: 'ADDRESS' });
const H = (text: string): Entity => ({ text, type: 'HEALTH' });
const I = (text: string): Entity => ({ text, type: 'ID_NUMBER' });
const E = (text: string): Entity => ({ text, type: 'EMAIL' });
const T = (text: string): Entity => ({ text, type: 'PHONE' });

export const GATE_DOCS: GoldDoc[] = [
  {
    id: 'report-email',
    text: `From: Chidi Okafor <chidi.okafor@haldenfreight.example>
Subject: Confidential report

I am writing to report my line manager, Victor Lindqvist, at Halden Freight. Since January he has asked me to backdate delivery notes for the Brennan account. When I refused, Victor moved me to night shifts and told Priya Raman in payroll to cut my overtime. I am afraid of losing my job if he learns this came from me. You can reach me on +44 7700 900152 after 6pm. Please do not contact me at work.

Chidi`,
    gold: [P('Chidi Okafor'), P('Chidi'), P('Victor Lindqvist'), P('Victor'), P('Priya Raman'), O('Halden Freight'), P('Brennan'), E('chidi.okafor@haldenfreight.example'), T('+44 7700 900152')],
  },
  {
    id: 'interview-notes',
    text: `Interview notes, case WB-2026-014. Present: investigator Laura Mendes, witness Tomasz Wójcik (employee no. 48213).

Tomasz confirmed he saw Mr Lindqvist edit the delivery log on 3 March. He said Wójcik's own shifts were changed the week after he spoke to Okafor. He has been signed off with anxiety since 10 March and takes sertraline. He asked that his name is not shared with the depot at 14 Quarry Road, Sheffield S9 2TX.`,
    gold: [P('Laura Mendes'), P('Tomasz Wójcik'), P('Tomasz'), P('Lindqvist'), P('Wójcik'), P('Okafor'), I('WB-2026-014'), I('48213'), H('anxiety'), H('sertraline'), A('14 Quarry Road, Sheffield S9 2TX')],
  },
  {
    id: 'lowercase-chat',
    text: `chat export:
[09:14] rose: did you send the thing about victor to hr?
[09:15] mark: not yet. amara says wait until friday, she will back us up
[09:15] rose: ok but mark, will you sign it too? i can't be the only name on it
[09:17] mark: yes. tell amara i'm in. my personal mail is mark.ellery@postbox.example`,
    gold: [P('rose'), P('victor'), P('mark'), P('amara'), E('mark.ellery@postbox.example')],
  },
  {
    id: 'common-word-names',
    text: `Summary for file. Rose Baker and Mark Stone both state that Will Hunter approved the invoices. Baker says she raised it with April Summers in finance in May. Stone is willing to testify. Hunter denies everything and says Summers signed off. Grace Young from Northgate Audit LLP will review the March and April ledgers.`,
    gold: [P('Rose Baker'), P('Mark Stone'), P('Will Hunter'), P('Baker'), P('April Summers'), P('Stone'), P('Hunter'), P('Summers'), P('Grace Young'), O('Northgate Audit LLP')],
  },
  {
    id: 'initials-and-ids',
    text: `Ref HR/88-2217. Complainant (J.K., badge B-30911) alleges that the regional director, N. Achterberg, instructed staff at Meridian Care Homes to alter medication records. J.K. is currently on leave following a diagnosis of depression. Contact via j.koroma@meridiancare.example or 01632 960 441. Passport no. 533401872 was supplied as proof of identity.`,
    gold: [P('J.K.'), P('N. Achterberg'), O('Meridian Care Homes'), I('HR/88-2217'), I('B-30911'), I('533401872'), H('depression'), E('j.koroma@meridiancare.example'), T('01632 960 441')],
  },
  {
    id: 'non-english-names',
    text: `Compte rendu / meeting record. Nguyễn Thị Hoa met with Søren Kjærgaard and Aïcha Benali at the offices of Brightwater Énergie, 8 rue des Tanneurs, 69005 Lyon. Hoa presented emails showing that Kjærgaard pressured Benali to withdraw her statement. Aïcha is pregnant and worried about her contract renewal. José Ángel Muñoz Ortiz from the works council attended as observer.`,
    gold: [P('Nguyễn Thị Hoa'), P('Søren Kjærgaard'), P('Aïcha Benali'), P('Hoa'), P('Kjærgaard'), P('Benali'), P('Aïcha'), P('José Ángel Muñoz Ortiz'), O('Brightwater Énergie'), A('8 rue des Tanneurs, 69005 Lyon'), H('pregnant')],
  },
  {
    id: 'reply-draft-context',
    text: `Dear Ms Farouk,

Thank you for your message of 12 May. I confirm that your report about Daniel Petrov has been logged and that only I and my colleague Ingrid Solberg have access to it. Ravensworth Council's policy guarantees that your identity will not be disclosed to Mr Petrov or to anyone in the Housing department. Ingrid will call you on 020 7946 0321 this week.

Kind regards,
Helen Abara, Abara Workplace Consulting`,
    gold: [P('Farouk'), P('Daniel Petrov'), P('Ingrid Solberg'), P('Petrov'), P('Ingrid'), P('Helen Abara'), O("Ravensworth Council"), O('Abara Workplace Consulting'), T('020 7946 0321')],
  },
  {
    id: 'dense-narrative',
    text: `Timeline prepared by the investigator. On 2 February, warehouse supervisor Kwame Boateng emailed Sinead O'Connor (compliance) from kwame.b@tessellate.example saying that Dmitri had told the night team to ignore the temperature alarms. O'Connor forwarded it to Dr. Yusuf Demir, the site doctor, because two workers, Lena Fischer and a temp known only as "Bobby", had been treated for frostbite. Fischer later withdrew her complaint. Boateng's car, plate LK21 XGB, was scratched in the Tessellate Foods car park the next day. He lives at Flat 3, 27 Harbour Street, Hull HU1 1AA and has asked for his address to be kept out of the file.`,
    gold: [P('Kwame Boateng'), P("Sinead O'Connor"), P('Dmitri'), P("O'Connor"), P('Yusuf Demir'), P('Lena Fischer'), P('Bobby'), P('Fischer'), P('Boateng'), O('Tessellate Foods'), E('kwame.b@tessellate.example'), I('LK21 XGB'), H('frostbite'), A('Flat 3, 27 Harbour Street, Hull HU1 1AA')],
  },
];
