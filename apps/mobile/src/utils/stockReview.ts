import type { DrugBrand, SetStockManyBody, StockMatch } from '@uposhom/shared';

/** One line of an uploaded file or scanned list, with what the owner decided about it. */
export interface ReviewRow {
  key: string;
  match: StockMatch;
  /** The catalogue medicine this line stands for, or null until the owner picks one. */
  drug: DrugBrand | null;
  /** Ticked: it will be saved. Never true without a medicine. */
  included: boolean;
}

/** Only medicines that matched exactly start ticked; the owner decides on everything else. */
export function toReviewRows(matches: StockMatch[], firstKey = 0): ReviewRow[] {
  return matches.map((match, i) => ({
    key: String(firstKey + i),
    match,
    drug: match.drug,
    included: match.result === 'VERIFIED' && match.drug !== null,
  }));
}

/** Another page of the same list: a medicine already in the review is not listed twice. */
export function appendMatches(rows: ReviewRow[], matches: StockMatch[]): ReviewRow[] {
  const listed = new Set(rows.flatMap((r) => (r.drug ? [r.drug.id] : [])));
  const fresh = matches.filter((m) => !m.drug || !listed.has(m.drug.id));
  return [...rows, ...toReviewRows(fresh, rows.length)];
}

/** The ticked medicines, each once: in stock when any of its lines is. */
export function toStockItems(rows: ReviewRow[]): SetStockManyBody['items'] {
  const items = new Map<string, SetStockManyBody['items'][number]>();
  for (const { drug, included, match } of rows) {
    if (!drug || !included) continue;
    const same = items.get(drug.id);
    if (!same) items.set(drug.id, { drugId: drug.id, status: match.status });
    else if (match.status === 'IN_STOCK') same.status = 'IN_STOCK';
  }
  return [...items.values()];
}

/** What needs the owner first, then what is ready, then what is not in the catalogue. */
export function reviewSections(
  rows: ReviewRow[],
): Array<{ result: StockMatch['result']; data: ReviewRow[] }> {
  return (['CHECK', 'VERIFIED', 'NOT_FOUND'] as const)
    .map((result) => ({ result, data: rows.filter((r) => r.match.result === result) }))
    .filter((s) => s.data.length > 0);
}
