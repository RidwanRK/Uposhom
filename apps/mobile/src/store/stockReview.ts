import { create } from 'zustand';
import type { DrugBrand, StockMatchResponse } from '@uposhom/shared';
import { appendMatches, toReviewRows, type ReviewRow } from '../utils/stockReview';

/**
 * The uploaded or scanned stock list being reviewed. Nothing in it is saved on the server yet, so it
 * stays here (in memory) when the owner leaves the screen, until it is saved or replaced.
 */
interface StockReviewState {
  rows: ReviewRow[];
  /** The file had more rows than one upload takes. */
  truncated: boolean;
  start: (res: StockMatchResponse) => void;
  append: (res: StockMatchResponse) => void;
  choose: (key: string, drug: DrugBrand) => void;
  toggle: (key: string) => void;
  clear: () => void;
}

export const useStockReview = create<StockReviewState>()((set) => ({
  rows: [],
  truncated: false,
  start: (res) => set({ rows: toReviewRows(res.matches), truncated: res.truncated }),
  append: (res) =>
    set((s) => ({
      rows: appendMatches(s.rows, res.matches),
      truncated: s.truncated || res.truncated,
    })),
  choose: (key, drug) =>
    set((s) => ({
      rows: s.rows.map((r) => (r.key === key ? { ...r, drug, included: true } : r)),
    })),
  toggle: (key) =>
    set((s) => ({
      rows: s.rows.map((r) => (r.key === key && r.drug ? { ...r, included: !r.included } : r)),
    })),
  clear: () => set({ rows: [], truncated: false }),
}));
