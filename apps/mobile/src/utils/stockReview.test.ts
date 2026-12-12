import { beforeEach, describe, expect, it } from 'vitest';
import type { DrugBrand, StockMatch } from '@uposhom/shared';
import { useStockReview } from '../store/stockReview';
import { reviewSections, toReviewRows, toStockItems } from './stockReview';

const drug = (id: string): DrugBrand => ({
  id,
  nameEn: id,
  nameBn: id,
  generic: 'g',
  strength: '10mg',
  form: 'Tablet',
  manufacturer: 'm',
  indicativePrice: 1,
});
const verified = (id: string, status: StockMatch['status'] = 'IN_STOCK'): StockMatch => ({
  input: id,
  result: 'VERIFIED',
  drug: drug(id),
  suggestions: [],
  status,
});
const check: StockMatch = {
  input: 'Nappa',
  result: 'CHECK',
  drug: null,
  suggestions: [drug('napa')],
  status: 'IN_STOCK',
};
const unknown: StockMatch = { ...check, input: 'Zzqxv', result: 'NOT_FOUND', suggestions: [] };

describe('stock list review', () => {
  beforeEach(() => useStockReview.getState().clear());
  const review = () => useStockReview.getState();
  const ids = () => toStockItems(review().rows).map((i) => i.drugId);

  it('ticks only exact matches, and puts what needs checking first', () => {
    const rows = toReviewRows([verified('seclo'), unknown, check]);
    expect(toStockItems(rows)).toEqual([{ drugId: 'seclo', status: 'IN_STOCK' }]);
    expect(reviewSections(rows).map((s) => [s.result, s.data.length])).toEqual([
      ['CHECK', 1],
      ['VERIFIED', 1],
      ['NOT_FOUND', 1],
    ]);
  });

  it('adds a line once the owner picks its medicine, and leaves out unticked ones', () => {
    review().start({ matches: [verified('seclo'), check, unknown], truncated: false });
    review().toggle('1'); // no medicine yet: cannot be ticked
    expect(ids()).toEqual(['seclo']);
    review().choose('1', drug('napa'));
    expect(ids()).toEqual(['seclo', 'napa']);
    review().toggle('0');
    expect(ids()).toEqual(['napa']);
  });

  it('saves a medicine once, in stock when any of its lines is', () => {
    review().start({ matches: [verified('napa', 'OUT_OF_STOCK'), check], truncated: false });
    expect(toStockItems(review().rows)).toEqual([{ drugId: 'napa', status: 'OUT_OF_STOCK' }]);
    review().choose('1', drug('napa'));
    expect(toStockItems(review().rows)).toEqual([{ drugId: 'napa', status: 'IN_STOCK' }]);
  });

  it('appends another page without repeating medicines or losing choices', () => {
    review().start({ matches: [verified('seclo'), check], truncated: true });
    review().choose('1', drug('napa'));
    review().append({ matches: [verified('seclo'), verified('ace'), unknown], truncated: false });
    expect(ids()).toEqual(['seclo', 'napa', 'ace']);
    const keys = review().rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(review().truncated).toBe(true);
  });
});
