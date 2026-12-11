import { describe, expect, it } from 'vitest';
import { summaryHtml, type SummaryLabels } from './summaryPdf';

const labels = Object.fromEntries(
  [
    'title',
    'symptoms',
    'onset',
    'duration',
    'severity',
    'triggers',
    'associated',
    'medicines',
    'recent',
    'disclaimer',
    'entries',
    'when',
    'emergency',
    'details',
    'qa',
    'skipped',
    'medicinesThen',
    'noMedicinesThen',
  ].map((k) => [k, `[${k}]`]),
) as unknown as SummaryLabels;
const format = { when: (iso: string) => iso, medicine: (m: { name: string }) => `${m.name}!` };
const medicine = (name: string) => ({
  name,
  pattern: '1+0+1',
  mealRelation: 'PC',
  asNeeded: false,
  since: '2026-11-22',
});
const base = { symptoms: 'cough', currentMedicines: [], recentPrescriptions: [] };

describe('doctor summary PDF', () => {
  it('lists the medicines right after each symptom', () => {
    const entry = (symptoms: string, names: string[]) => ({
      loggedAt: '2026-11-22T10:00:00+06:00',
      symptoms,
      redFlag: false,
      medicines: names.map(medicine),
    });
    const html = summaryHtml(
      { ...base, entries: [entry('fever', ['Napa <b>']), entry('rash', [])] },
      'Rahim',
      'today',
      labels,
      format,
    );
    const order = ['<td>fever</td>', 'Napa &lt;b&gt;!', '<td>rash</td>', '[noMedicinesThen]'];
    const found = order.map((s) => html.indexOf(s));
    expect(found).not.toContain(-1);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
  });

  it('puts them under the symptom of a single entry', () => {
    const html = summaryHtml(
      { ...base, medicinesThen: [medicine('Losartan')] },
      'Rahim',
      'today',
      labels,
      format,
    );
    expect(html.indexOf('Losartan!')).toBeGreaterThan(html.indexOf('cough'));
    expect(html).toContain('[medicinesThen]');
  });
});
