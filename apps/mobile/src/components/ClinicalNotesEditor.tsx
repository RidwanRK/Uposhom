import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PrescriptionClinicalNotes } from '@uposhom/shared';
import { useT } from '../i18n';
import { hasClinicalNotes } from '../store/draft';
import { MIN_TOUCH } from '../theme/spacing';
import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';
import { TextField } from './TextField';

interface Props {
  notes: PrescriptionClinicalNotes;
  onChange: (patch: Partial<PrescriptionClinicalNotes>) => void;
}

const splitList = (raw: string): string[] =>
  raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

/**
 * Editable doctor's notes card on the prescription confirm screen.
 * Starts expanded when OCR detected symptoms/diagnosis/advice/follow-up, and stays collapsible
 * so users can review, correct, or add clinical context used to generate the bilingual summary.
 */
export function ClinicalNotesEditor({ notes, onChange }: Props) {
  const t = useT();
  const [open, setOpen] = useState(() => hasClinicalNotes(notes));
  const [symptomsText, setSymptomsText] = useState(() => notes.symptoms.join(', '));
  const [vitalsText, setVitalsText] = useState(() => notes.vitals.join(', '));
  const [investigationsText, setInvestigationsText] = useState(() =>
    notes.investigations.join(', '),
  );
  const [adviceText, setAdviceText] = useState(() => notes.advice.join(', '));

  // Sync if a fresh draft replaces the store while mounted.
  useEffect(() => {
    const nextSymptoms = notes.symptoms.join(', ');
    if (splitList(symptomsText).join('|') !== notes.symptoms.join('|')) {
      setSymptomsText(nextSymptoms);
    }
    const nextVitals = notes.vitals.join(', ');
    if (splitList(vitalsText).join('|') !== notes.vitals.join('|')) {
      setVitalsText(nextVitals);
    }
    const nextInv = notes.investigations.join(', ');
    if (splitList(investigationsText).join('|') !== notes.investigations.join('|')) {
      setInvestigationsText(nextInv);
    }
    const nextAdvice = notes.advice.join(', ');
    if (splitList(adviceText).join('|') !== notes.advice.join('|')) {
      setAdviceText(nextAdvice);
    }
  }, [notes.symptoms, notes.vitals, notes.investigations, notes.advice]);

  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={{
          minHeight: MIN_TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Icon name="clipboard-text-outline" size={24} color="primary" />
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">{t('confirm.notesTitle')}</Text>
          {!open ? (
            <Text variant="caption" numberOfLines={1}>
              {notes.diagnosis || notes.symptoms.join(', ') || t('confirm.notesHint')}
            </Text>
          ) : null}
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={24} color="onSurfaceVariant" />
      </Pressable>

      {open ? (
        <View style={{ gap: 12 }}>
          <Text variant="caption">{t('confirm.notesHint')}</Text>

          <TextField
            label={t('confirm.notesDoctor')}
            value={notes.doctorName ?? ''}
            onChangeText={(v) => onChange({ doctorName: v })}
            placeholder={t('confirm.notesDoctorPlaceholder')}
          />

          <TextField
            label={t('confirm.notesSymptoms')}
            value={symptomsText}
            onChangeText={(v) => {
              setSymptomsText(v);
              onChange({ symptoms: splitList(v) });
            }}
            placeholder={t('confirm.notesSymptomsPlaceholder')}
          />

          <TextField
            label={t('confirm.notesDiagnosis')}
            value={notes.diagnosis ?? ''}
            onChangeText={(v) => onChange({ diagnosis: v })}
            placeholder={t('confirm.notesDiagnosisPlaceholder')}
          />

          <TextField
            label={t('confirm.notesVitals')}
            value={vitalsText}
            onChangeText={(v) => {
              setVitalsText(v);
              onChange({ vitals: splitList(v) });
            }}
            placeholder={t('confirm.notesVitalsPlaceholder')}
          />

          <TextField
            label={t('confirm.notesInvestigations')}
            value={investigationsText}
            onChangeText={(v) => {
              setInvestigationsText(v);
              onChange({ investigations: splitList(v) });
            }}
            placeholder={t('confirm.notesInvestigationsPlaceholder')}
          />

          <TextField
            label={t('confirm.notesAdvice')}
            value={adviceText}
            onChangeText={(v) => {
              setAdviceText(v);
              onChange({ advice: splitList(v) });
            }}
            placeholder={t('confirm.notesAdvicePlaceholder')}
            multiline
          />

          <TextField
            label={t('confirm.notesFollowUp')}
            value={notes.followUp ?? ''}
            onChangeText={(v) => onChange({ followUp: v })}
            placeholder={t('confirm.notesFollowUpPlaceholder')}
          />
        </View>
      ) : null}
    </Card>
  );
}
