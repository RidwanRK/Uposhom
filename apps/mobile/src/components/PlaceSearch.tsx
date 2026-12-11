import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { PlaceSuggestion } from '@uposhom/shared';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { useT } from '../i18n';
import { colors } from '../theme/colors';
import { MIN_TOUCH, elevation, radius } from '../theme/spacing';
import { Icon } from './Icon';
import { Text } from './Text';
import { TextField } from './TextField';
import type { LatLng } from './MapPicker.types';

/**
 * One search = one session token, shared by the suggestions and the pick, so Google bills it as a
 * single Place Details call. A new token after each pick. It only has to keep searches apart, not
 * be secret, so Math.random is enough.
 */
function newSession(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface Props {
  /** Where the map is now: places near it come first. */
  near: LatLng;
  /** The chosen place's point. The map moves there; the user still fine-tunes the pin. */
  onPick: (point: LatLng) => void;
}

/**
 * Search box over the map picker (Google Places, through our server). Typing shows up to five
 * places; tapping one moves the map there. When search fails, the message says to move the map by
 * hand, which always works.
 */
export function PlaceSearch({ near, onPick }: Props) {
  const t = useT();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const session = useRef(newSession());
  /** The newest call: answers to older ones arrive late and are dropped. */
  const latest = useRef(0);
  /** After a pick the box shows the place's name, which is not a new search. */
  const picked = useRef(false);
  const nearRef = useRef(near);
  nearRef.current = near;

  const failText = (e: unknown) =>
    e instanceof ApiError && e.code === 'RATE_LIMITED'
      ? t('map.searchLimit')
      : e instanceof ApiError && e.code === 'NOT_FOUND'
        ? t('map.searchNone')
        : t('map.searchFailed');

  useEffect(() => {
    const text = q.trim();
    if (picked.current || text.length < 2) {
      latest.current++;
      setResults(null);
      setBusy(false);
      return;
    }
    const id = ++latest.current;
    setBusy(true);
    const timer = setTimeout(() => {
      api.places
        .autocomplete({ q: text, session: session.current, near: nearRef.current })
        .then((r) => {
          if (id !== latest.current) return;
          setResults(r.suggestions.slice(0, 5));
          setMessage(r.suggestions.length === 0 ? t('map.searchNone') : null);
        })
        .catch((e: unknown) => {
          if (id !== latest.current) return;
          setResults(null);
          setMessage(failText(e));
        })
        .finally(() => {
          if (id === latest.current) setBusy(false);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const pick = async (s: PlaceSuggestion) => {
    Keyboard.dismiss();
    picked.current = true;
    const id = ++latest.current;
    setQ(s.main);
    setResults(null);
    setMessage(null);
    setBusy(true);
    try {
      const point = await api.places.location({ placeId: s.placeId, session: session.current });
      if (id === latest.current) onPick(point);
    } catch (e) {
      if (id === latest.current) setMessage(failText(e));
    } finally {
      session.current = newSession();
      if (id === latest.current) setBusy(false);
    }
  };

  const clear = () => {
    picked.current = false;
    setQ('');
    setMessage(null);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.field}>
        <TextField
          icon="magnify"
          value={q}
          onChangeText={(v) => {
            picked.current = false;
            setQ(v);
          }}
          placeholder={t('map.search')}
          accessibilityLabel={t('map.search')}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={100}
          trailing={
            busy ? (
              <ActivityIndicator color={colors.primary} style={styles.trailing} />
            ) : q ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('map.clearSearch')}
                onPress={clear}
                style={styles.trailing}
              >
                <Icon name="close" size={24} color="onSurfaceVariant" />
              </Pressable>
            ) : null
          }
        />
      </View>
      {results && results.length > 0 ? (
        <View style={styles.list}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {results.map((s, i) => (
              <SuggestionRow
                key={s.placeId}
                suggestion={s}
                first={i === 0}
                onPress={() => void pick(s)}
              />
            ))}
          </ScrollView>
        </View>
      ) : message ? (
        <View style={[styles.list, styles.note]}>
          <Text variant="bodyMedium" accessibilityLiveRegion="polite">
            {message}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * One suggestion: pin, then name over address, on one line. The pressed look is kept in state, not
 * in a `style={({ pressed }) => ...}` function: NativeWind's wrapper drops function styles on
 * Pressable, which stacked the pin above the text and lost the row's padding and divider.
 */
function SuggestionRow({
  suggestion: s,
  first,
  onPress,
}: {
  suggestion: PlaceSuggestion;
  first: boolean;
  onPress: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={s.secondary ? `${s.main}, ${s.secondary}` : s.main}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[styles.row, !first && styles.divider, pressed && styles.rowPressed]}
    >
      <Icon name="map-marker-outline" size={22} color="primary" />
      <View style={styles.rowText}>
        <Text variant="titleMedium" numberOfLines={1}>
          {s.main}
        </Text>
        {s.secondary ? (
          <Text variant="bodyMedium" color="onSurfaceVariant" numberOfLines={1}>
            {s.secondary}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 12, left: 12, right: 12, gap: 8 },
  field: { borderRadius: radius.pill, ...elevation.raised },
  trailing: {
    width: MIN_TOUCH - 8,
    height: MIN_TOUCH - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 320,
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
    ...elevation.raised,
  },
  note: { padding: 16 },
  row: {
    minHeight: MIN_TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowPressed: { backgroundColor: colors.surfaceContainer },
  rowText: { flex: 1, gap: 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.outlineVariant },
});
