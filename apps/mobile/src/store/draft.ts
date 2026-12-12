import { create } from 'zustand';
import type {
  BrandMatchStatus,
  BrandSuggestion,
  ExtractedItem,
  PrescriptionClinicalNotes,
} from '@uposhom/shared';

export const emptyClinicalNotes = (): PrescriptionClinicalNotes => ({
  symptoms: [],
  vitals: [],
  investigations: [],
  advice: [],
});

export function hasClinicalNotes(notes: PrescriptionClinicalNotes): boolean {
  return (
    Boolean(
      notes.doctorName?.trim() ||
        notes.specialty?.trim() ||
        notes.visitDate?.trim() ||
        notes.diagnosis?.trim() ||
        notes.followUp?.trim(),
    ) ||
    notes.symptoms.some((s) => s.trim().length > 0) ||
    notes.vitals.some((s) => s.trim().length > 0) ||
    notes.investigations.some((s) => s.trim().length > 0) ||
    notes.advice.some((s) => s.trim().length > 0)
  );
}

/** One editable medicine card on the confirm screen. `pattern` is canonical Latin ('1+0+1'). */
export interface DraftItem {
  key: string;
  brandName: string;
  /** Original medicine name understood by the AI before DGDA cross-checking. */
  rawBrandName?: string;
  brandMatchStatus?: BrandMatchStatus;
  matchedDrugId?: string;
  /** Closest distinct medicine candidates from the DGDA database. */
  brandSuggestions?: BrandSuggestion[];
  /** False when the name was unmatched or ambiguous until the user confirms/edits/picks one. */
  brandConfirmed: boolean;
  genericName?: string;
  strength: string;
  form: string;
  pattern: string;
  mealRelation: ExtractedItem['mealRelation'];
  durationDays: number;
  pillCount?: number;
  /** 0-1. Items added on the confirm screen are 1: a person typed them from the prescription. */
  confidence: number;
  /** Only a person can turn this on, never the AI (design.md 6.3). Always starts false. */
  isCritical: boolean;
  /** Added on the confirm screen (a medicine the scan missed), not read from the photo. */
  manual: boolean;
}

interface DraftState {
  draftId: string | null;
  imageUri: string | null;
  transcript: string;
  items: DraftItem[];
  clinicalNotes: PrescriptionClinicalNotes;
  /**
   * A scanned prescription's draft. There is no other way in: medicines come only from a
   * prescription, so the confirm screen always has a draft and its photo.
   */
  start: (d: {
    draftId: string;
    imageUri: string;
    transcript: string;
    items: ExtractedItem[];
    clinicalNotes?: PrescriptionClinicalNotes;
  }) => void;
  update: (key: string, patch: Partial<DraftItem>) => void;
  updateNotes: (patch: Partial<PrescriptionClinicalNotes>) => void;
  add: () => void;
  remove: (key: string) => void;
  reset: () => void;
}

let counter = 0;
const nextKey = () => `item_${Date.now()}_${counter++}`;

export const blankItem = (): DraftItem => ({
  key: nextKey(),
  brandName: '',
  brandConfirmed: true,
  strength: '',
  form: 'Tablet',
  pattern: '',
  mealRelation: 'PC',
  durationDays: 7,
  confidence: 1,
  isCritical: false,
  manual: true,
});

export const useDraft = create<DraftState>((set) => ({
  draftId: null,
  imageUri: null,
  transcript: '',
  items: [],
  clinicalNotes: emptyClinicalNotes(),

  start: ({ draftId, imageUri, transcript, items, clinicalNotes }) =>
    set({
      draftId,
      imageUri,
      transcript,
      clinicalNotes: clinicalNotes
        ? {
            ...emptyClinicalNotes(),
            ...clinicalNotes,
            symptoms: [...(clinicalNotes.symptoms ?? [])],
            vitals: [...(clinicalNotes.vitals ?? [])],
            investigations: [...(clinicalNotes.investigations ?? [])],
            advice: [...(clinicalNotes.advice ?? [])],
          }
        : emptyClinicalNotes(),
      items: items.map((i) => ({
        key: nextKey(),
        brandName: i.brandName,
        rawBrandName: i.rawBrandName,
        brandMatchStatus: i.brandMatchStatus,
        matchedDrugId: i.matchedDrugId,
        brandSuggestions: i.brandSuggestions,
        brandConfirmed:
          i.brandMatchStatus !== 'unmatched' && i.brandMatchStatus !== 'needs_confirmation',
        genericName: i.genericName,
        strength: i.strength,
        form: i.form,
        pattern: i.pattern,
        mealRelation: i.mealRelation,
        durationDays: i.durationDays,
        pillCount: i.pillCount,
        confidence: i.confidence,
        isCritical: false, // never trust a model-supplied critical flag
        manual: false,
      })),
    }),

  update: (key, patch) =>
    set((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })),

  updateNotes: (patch) =>
    set((s) => ({ clinicalNotes: { ...s.clinicalNotes, ...patch } })),

  add: () => set((s) => ({ items: [...s.items, blankItem()] })),
  remove: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),
  reset: () =>
    set({
      draftId: null,
      imageUri: null,
      transcript: '',
      items: [],
      clinicalNotes: emptyClinicalNotes(),
    }),
}));
