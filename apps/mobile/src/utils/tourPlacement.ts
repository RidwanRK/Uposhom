/** Where the button guide draws its lit area and its card. Plain numbers, so it can be tested. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Breathing room between a button and the edge of the light around it. */
const PAD = 6;
/** A tall block (the day path, a form section) is lit only this far down, to leave room for the card. */
const MAX_SHARE = 0.42;
const GAP = 14;

/**
 * The lit area: the button with a little room around it, kept inside the screen and inside the
 * scrolling page it sits in (`clip`), so it never spills over the bars above and below.
 */
export function litArea(target: Box, screen: Box, clip?: Box | null): Box {
  const top = Math.max(screen.y, clip ? clip.y : screen.y);
  const bottom = Math.min(
    screen.y + screen.height,
    clip ? clip.y + clip.height : screen.y + screen.height,
  );
  const x = Math.max(screen.x + 2, target.x - PAD);
  const y = Math.max(top, target.y - PAD);
  const right = Math.min(screen.x + screen.width - 2, target.x + target.width + PAD);
  const end = Math.min(bottom, target.y + target.height + PAD);
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.min(Math.max(0, end - y), screen.height * MAX_SHARE),
  };
}

/**
 * The top of the card: under the lit area when it fits, else above it, else against the edge with
 * more room (so it covers as little of the button as it can).
 */
export function cardTop(lit: Box, cardHeight: number, top: number, bottom: number): number {
  const under = lit.y + lit.height + GAP;
  if (under + cardHeight <= bottom) return under;
  const over = lit.y - GAP - cardHeight;
  if (over >= top) return over;
  const roomUnder = bottom - (lit.y + lit.height);
  const roomOver = lit.y - top;
  return roomUnder >= roomOver ? Math.max(top, bottom - cardHeight) : top;
}

/**
 * How far to scroll a page (its new offset) so the button is comfortably in view, or null when it
 * already is. It lands in the upper part of the page, which leaves room for the card under it.
 */
export function revealOffset(target: Box, page: Box, offset: number): number | null {
  const above = target.y < page.y;
  // A tall block only has to start in view, high enough for its lit part to show.
  const needed = Math.min(target.height, page.height * MAX_SHARE);
  const below = target.y + needed > page.y + page.height;
  if (!above && !below) return null;
  const lead = Math.max(PAD * 2, (page.height - Math.min(target.height, page.height)) * 0.25);
  const next = Math.max(0, Math.round(offset + target.y - page.y - lead));
  return Math.abs(next - offset) < 2 ? null : next;
}

export const sameBox = (a: Box, b: Box): boolean =>
  Math.abs(a.x - b.x) < 1 &&
  Math.abs(a.y - b.y) < 1 &&
  Math.abs(a.width - b.width) < 1 &&
  Math.abs(a.height - b.height) < 1;
