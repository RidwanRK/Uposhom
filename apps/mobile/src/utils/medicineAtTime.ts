import type { MedicineAtTime } from '@uposhom/shared';
import type { TFn } from '../i18n';
import { toBn } from './bangla';
import { formatShortDateBn, formatTimeBn } from './dates';
import { mealLabel } from './meal';

/**
 * One medicine of a doctor summary as a line: name, how it is taken, since when, and the latest
 * dose before the symptom. Only what the server recorded; used by the screen and the PDF.
 */
export function medicineAtTimeLine(t: TFn, m: MedicineAtTime): string {
  const when = (iso: string) => `${formatShortDateBn(iso)}, ${formatTimeBn(iso)}`;
  const dose = m.lastDose;
  const status = (d: NonNullable<typeof dose>) =>
    d.status === 'TAKEN' || d.status === 'TAKEN_LATE'
      ? t('doctorSummary.doseTaken', { time: when(d.takenAt ?? d.dueAt) })
      : d.status === 'MISSED'
        ? t('doctorSummary.doseMissed')
        : d.status === 'SKIPPED'
          ? t('doctorSummary.doseSkipped')
          : t('doctorSummary.doseOpen');
  return [
    m.name,
    m.asNeeded ? t('rx.asNeeded') : toBn(m.pattern),
    mealLabel(t, m.mealRelation),
    t('doctorSummary.since', { date: formatShortDateBn(`${m.since}T12:00:00+06:00`) }),
    dose ? t('doctorSummary.lastDose', { time: when(dose.dueAt), status: status(dose) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
