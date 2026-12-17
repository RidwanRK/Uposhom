import { describe, expect, it } from 'vitest';
import { cardTop, litArea, revealOffset } from './tourPlacement';

const screen = { x: 0, y: 0, width: 400, height: 800 };

describe('litArea', () => {
  it('lights the button with a little room around it', () => {
    expect(litArea({ x: 100, y: 300, width: 80, height: 56 }, screen)).toEqual({
      x: 94,
      y: 294,
      width: 92,
      height: 68,
    });
  });

  it('stays on the screen for a block as wide as it', () => {
    const lit = litArea({ x: 0, y: 100, width: 400, height: 60 }, screen);
    expect(lit.x).toBeGreaterThan(0);
    expect(lit.x + lit.width).toBeLessThan(400);
  });

  it('never spills over the bars around a scrolling page', () => {
    const page = { x: 0, y: 100, width: 400, height: 600 };
    const lit = litArea({ x: 20, y: 680, width: 300, height: 60 }, screen, page);
    expect(lit.y + lit.height).toBe(700);
  });

  it('cuts a tall block short, so the card always has room beside it', () => {
    const lit = litArea({ x: 0, y: 100, width: 400, height: 650 }, screen);
    const top = cardTop(lit, 260, 30, 780);
    expect(top).toBeGreaterThanOrEqual(lit.y + lit.height);
    expect(top + 260).toBeLessThanOrEqual(780);
  });
});

describe('cardTop', () => {
  it('goes under the button, or over it when there is no room under', () => {
    const high = { x: 0, y: 60, width: 100, height: 60 };
    expect(cardTop(high, 240, 30, 780)).toBeGreaterThan(120);
    const low = { x: 0, y: 700, width: 100, height: 60 };
    expect(cardTop(low, 240, 30, 780) + 240).toBeLessThan(700);
  });

  it('stays on a small screen even when it fits on neither side', () => {
    const top = cardTop({ x: 0, y: 150, width: 100, height: 60 }, 260, 20, 380);
    expect(top).toBeGreaterThanOrEqual(20);
    expect(top + 260).toBeLessThanOrEqual(380);
  });
});

describe('revealOffset', () => {
  const page = { x: 0, y: 100, width: 400, height: 600 };

  it('leaves a button alone that is already in view', () => {
    expect(revealOffset({ x: 0, y: 300, width: 100, height: 56 }, page, 40)).toBeNull();
    expect(revealOffset({ x: 0, y: 100, width: 100, height: 56 }, page, 0)).toBeNull();
  });

  it('scrolls down to one below the page, and back up to one above it', () => {
    const down = revealOffset({ x: 0, y: 900, width: 100, height: 56 }, page, 0);
    expect(down).toBeGreaterThan(200);
    // After scrolling it sits inside the page, with room under it.
    expect(900 - down!).toBeGreaterThanOrEqual(page.y);
    expect(900 - down!).toBeLessThan(page.y + page.height / 2);
    expect(revealOffset({ x: 0, y: -200, width: 100, height: 56 }, page, 500)).toBeLessThan(300);
  });

  it('never asks for a negative offset', () => {
    expect(revealOffset({ x: 0, y: 60, width: 100, height: 56 }, page, 20)).toBe(0);
  });
});
