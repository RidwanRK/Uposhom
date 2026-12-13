import { Pressable, View } from 'react-native';
import { useLang } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH } from '../theme/spacing';
import { formAndStrengthBn } from '../utils/drug';
import { Text } from './Text';

export interface SuggestedDrug {
  id: string;
  nameEn: string;
  nameBn: string;
  generic: string;
  strength: string;
  form: string;
}

/** Medicines from the catalogue to tap instead of typing the whole name (the first four). */
export function SuggestionList<T extends SuggestedDrug>({
  drugs,
  onPick,
}: {
  drugs: T[];
  onPick: (drug: T) => void;
}) {
  const lang = useLang();
  return (
    <View style={{ gap: 6 }}>
      {drugs.slice(0, 4).map((d) => (
        <Pressable
          key={d.id}
          accessibilityRole="button"
          onPress={() => onPick(d)}
          style={{
            minHeight: MIN_TOUCH,
            backgroundColor: colors.tintMint,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 8,
            justifyContent: 'center',
          }}
        >
          <Text variant="titleMedium">
            {d.nameEn}{' '}
            <Text variant="bodyMedium">
              {lang === 'bn' && d.nameBn !== d.nameEn ? `${d.nameBn} · ` : ''}
              {d.generic}
            </Text>
          </Text>
          {/* The form tells apart medicines that share a name and strength (Napa tablet, Napa suppository). */}
          <Text variant="caption">{formAndStrengthBn(d.form, d.strength)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
