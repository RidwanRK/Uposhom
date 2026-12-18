import { useIsFocused } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';
import type { TourTargetId } from '../data/guides';
import type { Box } from '../utils/tourPlacement';

type Measurable = Pick<ComponentRef<typeof View>, 'measureInWindow'>;

/** A scrolling page, so the guide can bring a button further down into view. */
interface TourPage {
  node: () => Measurable | null;
  offset: () => number;
  scrollTo: (y: number, animated: boolean) => void;
}

interface Entry {
  node: () => Measurable | null;
  page: TourPage | null;
  press: () => void;
}

/** The buttons on the screen in front, by id. Screens behind it take theirs out. */
const targets = new Map<string, Entry>();

export const findTarget = (id: string): Entry | undefined => targets.get(id);

/** Where a view is in its window, or null when it is gone or has no size. */
export function measure(node: Measurable | null | undefined): Promise<Box | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    // A view taken off the screen meanwhile never answers.
    const timer = setTimeout(() => resolve(null), 250);
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
  });
}

const PageContext = createContext<TourPage | null>(null);

/**
 * Marks a button (or a block) the guide can light up. It is a plain View around the real thing: give
 * it the flex style the child had in its row. Outside a guide it does nothing.
 */
export function TourTarget({
  id,
  when = true,
  onGuidePress,
  children,
  ...view
}: ViewProps & {
  id: TourTargetId;
  /** False: not this one (only the first row of a list is lit). */
  when?: boolean;
  /** What the real button does, for the steps that open a tab or the menu. */
  onGuidePress?: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const page = useContext(PageContext);
  const focused = useIsFocused();
  const press = useRef(onGuidePress);
  useEffect(() => {
    press.current = onGuidePress;
  });
  useEffect(() => {
    if (!focused || !when) return;
    const entry: Entry = { node: () => ref.current, page, press: () => press.current?.() };
    targets.set(id, entry);
    return () => {
      if (targets.get(id) === entry) targets.delete(id);
    };
  }, [id, when, focused, page]);
  return (
    <View {...view} ref={ref} collapsable={false}>
      {children}
    </View>
  );
}

/** A vertical ScrollView whose buttons the guide can scroll to. Use it for a screen's main page. */
export function TourScrollView({ onScroll, children, ...rest }: ScrollViewProps) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const y = useRef(0);
  const page = useMemo<TourPage>(
    () => ({
      node: () => ref.current,
      offset: () => y.current,
      scrollTo: (to, animated) => ref.current?.scrollTo({ y: to, animated }),
    }),
    [],
  );
  return (
    <PageContext.Provider value={page}>
      <ScrollView
        scrollEventThrottle={16}
        {...rest}
        ref={ref}
        onScroll={(e) => {
          y.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
      >
        {children}
      </ScrollView>
    </PageContext.Provider>
  );
}
