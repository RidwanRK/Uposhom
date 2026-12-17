import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

import { stepsOf } from '../data/guides';
import { canStart, useTour, WELCOME } from './tour';

const tour = () => useTour.getState();
const me = 'user_1';

/** Plays a guide to its end, as someone who taps every lit button. */
function play() {
  for (let i = 0; i < 100 && tour().active; i++) {
    tour().markShown();
    tour().next();
  }
}

describe('useTour', () => {
  beforeEach(() =>
    useTour.setState({
      hydrated: true,
      joined: [me],
      done: {},
      active: null,
      missed: [],
      replaying: false,
    }),
  );

  it('welcomes a new account, walks every step, closes with a last card and is then done', () => {
    expect(canStart(tour(), 'family', me)).toBe(true);
    tour().start('family', me);
    expect(tour().active?.index).toBe(WELCOME);
    tour().markShown();
    for (let i = 0; i < stepsOf('family').length; i++) {
      tour().next();
      expect(tour().active?.index).toBe(i);
    }
    tour().next();
    expect(tour().active?.index).toBe(stepsOf('family').length); // the closing card
    tour().next();
    expect(tour().active).toBeNull();
    expect(canStart(tour(), 'family', me)).toBe(false);
  });

  it('holds a screen’s own guide back until the main one has been seen or closed', () => {
    expect(canStart(tour(), 'settings', me)).toBe(false);
    tour().start('family', me);
    expect(canStart(tour(), 'settings', me)).toBe(false);
    tour().finish();
    expect(canStart(tour(), 'settings', me)).toBe(true);
    tour().start('settings', me);
    expect(tour().active?.index).toBe(0); // straight to the first button
    play();
    expect(canStart(tour(), 'settings', me)).toBe(false);
  });

  it('opens nothing by itself for someone who already had an account', () => {
    const old = 'user_0';
    expect(canStart(tour(), 'family', old)).toBe(false);
    expect(canStart(tour(), 'settings', old)).toBe(false);
    // They asked for it in the menu: it runs once, straight from the first button.
    tour().replay(old);
    expect(canStart(tour(), 'family', old)).toBe(true);
    tour().start('family', old);
    expect(tour().active?.index).toBe(0);
    tour().interrupt();
    expect(canStart(tour(), 'family', old)).toBe(false);
  });

  it('keeps accounts on one phone apart', () => {
    tour().join('user_2');
    tour().start('family', me);
    tour().finish();
    expect(canStart(tour(), 'family', me)).toBe(false);
    expect(canStart(tour(), 'family', 'user_2')).toBe(true);
  });

  it('offers an interrupted guide again', () => {
    tour().start('family', me);
    tour().markShown();
    tour().next();
    tour().interrupt();
    expect(tour().active).toBeNull();
    expect(canStart(tour(), 'family', me)).toBe(true);
  });

  it('does not count a guide as seen when none of its buttons were on screen', () => {
    useTour.setState({ done: { [me]: ['family'] } });
    tour().start('reports', me);
    tour().next();
    expect(tour().active).toBeNull();
    expect(tour().done[me]).toEqual(['family']);
    expect(canStart(tour(), 'reports', me)).toBe(false); // nor tries again at once
  });

  it('goes back a step, and not past the first', () => {
    useTour.setState({ done: { [me]: ['family'] } });
    tour().start('settings', me);
    tour().next();
    tour().back();
    expect(tour().active).toMatchObject({ index: 0, forward: false });
    tour().back();
    expect(tour().active?.index).toBe(0);
  });

  it('replays everything from the first button', () => {
    tour().start('family', me);
    tour().finish();
    tour().replay(me);
    expect(canStart(tour(), 'family', me)).toBe(true);
    tour().start('family', me);
    expect(tour().active?.index).toBe(0); // asked for: no welcome card
    play();
    expect(canStart(tour(), 'settings', me)).toBe(true);
  });

  it('waits for what is stored before deciding anything', () => {
    useTour.setState({ hydrated: false });
    expect(canStart(tour(), 'family', me)).toBe(false);
    expect(canStart({ ...tour(), hydrated: true }, 'family', undefined)).toBe(false);
  });
});
