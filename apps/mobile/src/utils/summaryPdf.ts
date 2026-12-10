import type { DoctorSummary, MedicineAtTime } from '@uposhom/shared';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

export interface SummaryLabels {
  title: string;
  symptoms: string;
  onset: string;
  duration: string;
  severity: string;
  triggers: string;
  associated: string;
  medicines: string;
  recent: string;
  disclaimer: string;
  entries: string;
  when: string;
  emergency: string;
  details: string;
  qa: string;
  skipped: string;
  medicinesThen: string;
  noMedicinesThen: string;
}

/** How a time and a period are written in the PDF (the screen's own Bangla date formatting). */
export interface SummaryFormat {
  when: (iso: string) => string;
  /** One medicine the person was on, as a line of text. */
  medicine: (m: MedicineAtTime) => string;
}

/**
 * HTML for the doctor summary PDF, rendered on the phone by expo-print. It only lays out the structured
 * summary the server produced; every value is HTML-escaped. It states plainly that it is not a diagnosis.
 */
export function summaryHtml(
  s: DoctorSummary,
  profileName: string,
  dateText: string,
  l: SummaryLabels,
  f?: SummaryFormat,
): string {
  // Right after the symptoms of a single entry; a period has them under each entry instead.
  const then =
    !s.entries && s.medicinesThen
      ? `<tr><th>${esc(l.medicinesThen)}${s.loggedAt && f ? `<br/><small>${esc(f.when(s.loggedAt))}</small>` : ''}</th><td>${medicineLines(s.medicinesThen, l, f)}</td></tr>`
      : '';
  const row = (label: string, value?: string) =>
    value ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>` : '';
  const list = (items: string[]) => (items.length ? items.map(esc).join('<br/>') : '');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"/>
<style>
  body { font-family: 'Noto Sans Bengali', 'Noto Sans', sans-serif; color: #181d1b; padding: 24px; font-size: 16px; line-height: 1.6; }
  h1 { color: #00614f; font-size: 24px; margin: 0 0 4px; }
  .meta { color: #3e4945; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; width: 34%; vertical-align: top; padding: 8px; background: #ddf7ec; border: 1px solid #bdc9c4; }
  td { padding: 8px; border: 1px solid #bdc9c4; vertical-align: top; }
  .log th, .log td { font-size: 13px; padding: 6px; }
  .log th { width: auto; text-align: left; }
  .log td.when { white-space: nowrap; width: 22%; }
  .log td.meds { background: #f6faf7; }
  .flag { color: #b3261e; font-weight: 700; }
  h2 { font-size: 18px; color: #00614f; margin: 20px 0 8px; }
  .note { margin-top: 20px; padding: 12px; background: #f6faf7; border: 1px solid #bdc9c4; color: #3e4945; }
</style></head><body>
<h1>${esc(l.title)}</h1>
<div class="meta">${esc(profileName)} · ${esc(dateText)}</div>
<table>
${
  s.entries
    ? row(l.symptoms, s.symptoms)
    : `${row(l.symptoms, s.symptoms)}${then}${row(l.onset, s.onset)}${row(l.duration, s.duration)}${row(l.severity, s.severity)}${row(l.triggers, s.triggers)}${row(l.associated, s.associated)}`
}
<tr><th>${esc(l.medicines)}</th><td>${list(s.currentMedicines)}</td></tr>
<tr><th>${esc(l.recent)}</th><td>${list(s.recentPrescriptions)}</td></tr>
</table>
${s.entries?.length ? entriesTable(s, l, f) : ''}
${!s.entries && s.qa?.length ? qaTable(s, l) : ''}
<div class="note">${esc(l.disclaimer)}</div>
</body></html>`;
}

/** The medicines of one moment, one per line, or that there were none. */
function medicineLines(list: MedicineAtTime[], l: SummaryLabels, f?: SummaryFormat): string {
  if (!list.length) return esc(l.noMedicinesThen);
  return list.map((m) => esc(f ? f.medicine(m) : m.name)).join('<br/>');
}

/** Every follow-up question the journal asked, in order, with the answer as the person gave it. */
function qaTable(s: DoctorSummary, l: SummaryLabels): string {
  const rows = (s.qa ?? [])
    .map(
      (q, i) =>
        `<tr><th>${i + 1}. ${esc(q.question)}</th><td>${q.answer ? esc(q.answer) : `<i>${esc(l.skipped)}</i>`}</td></tr>`,
    )
    .join('');
  return `<h2>${esc(l.qa)}</h2>
<table class="log">
${rows}
</table>`;
}

/** A period summary: one row per journal entry, oldest first, so the doctor sees how it went. */
function entriesTable(s: DoctorSummary, l: SummaryLabels, f?: SummaryFormat): string {
  const known = (v?: string) => (v && v !== 'অনুল্লেখিত' && v !== 'উল্লেখ করা হয়নি' ? v : '');
  const rows = (s.entries ?? [])
    .map((e) => {
      const details = [
        known(e.onset) && `${l.onset}: ${known(e.onset)}`,
        known(e.triggers) && `${l.triggers}: ${known(e.triggers)}`,
        known(e.associated) && `${l.associated}: ${known(e.associated)}`,
      ]
        .filter(Boolean)
        .map((d) => esc(d as string))
        .join('<br/>');
      const what = e.redFlag
        ? `${esc(e.symptoms)} <span class="flag">(${esc(l.emergency)})</span>`
        : esc(e.symptoms);
      return `<tr><td class="when">${esc(f ? f.when(e.loggedAt) : e.loggedAt)}</td><td>${what}</td><td>${esc(known(e.severity))}</td><td>${esc(known(e.duration))}</td><td>${details}</td></tr>${
        e.medicines
          ? `<tr><td class="meds" colspan="5"><b>${esc(l.medicinesThen)}</b><br/>${medicineLines(e.medicines, l, f)}</td></tr>`
          : ''
      }`;
    })
    .join('');
  return `<h2>${esc(l.entries)}</h2>
<table class="log">
<tr><th>${esc(l.when)}</th><th>${esc(l.symptoms)}</th><th>${esc(l.severity)}</th><th>${esc(l.duration)}</th><th>${esc(l.details)}</th></tr>
${rows}
</table>`;
}
