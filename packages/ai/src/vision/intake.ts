/**
 * Prescription Vision Intake Pipeline
 *
 * Integrates:
 * 1. OpenRouter Vision OCR (extractPrescriptionVision)
 * 2. Brand validation & fuzzy match against local DGDA drug catalog
 * 3. Dosage pattern syntax verification
 * 4. Deterministic Numeric Guard: validates extracted numbers against raw transcribed text
 * 5. Low-confidence highlighting (< 0.75) for mobile side-by-side visual confirm screen
 */

import {
  type BrandMatchStatus,
  type BrandSuggestion,
  type ExtractedItem,
  type PrescriptionClinicalNotes,
  uploadAndParseResponse,
} from '@uposhom/shared';
import { extractPrescriptionVision, type OcrExtractionOptions } from './ocr-extract.js';
import { extractNumbers, normalizeDigits } from '../guards/numeric-guard.js';
import { type DgdaDrugRecord } from '../agents/generic-agent.js';
import {
  matchBrand,
  type BrandMatchHints,
  type MatchReason,
} from '../matching/brand-matcher.js';

export interface IntakeItemValidation extends ExtractedItem {
  isBrandVerifiedInDgda: boolean;
  matchedDgdaDrugId?: string;
  isPatternValid: boolean;
  numericDiscrepancy: boolean;
  discrepancyDetails: string[];
  requiresManualReview: boolean;
}

export interface PrescriptionIntakeResult {
  draftPrescriptionId: string;
  transcribedText: string;
  extractedItems: IntakeItemValidation[];
  clinicalNotes?: PrescriptionClinicalNotes;
  overallConfidence: number;
  hasLowConfidenceItems: boolean;
  hasNumericDiscrepancies: boolean;
  requiresReviewCount: number;
}

/**
 * Validates a brand name against the DGDA catalog using exact, alias, edit-distance,
 * and trigram matching with optional strength/form disambiguation hints.
 */
export function matchBrandInDgda(
  brandName: string,
  hints?: BrandMatchHints,
): {
  matched: boolean;
  drug?: DgdaDrugRecord;
  score?: number;
  matchReason?: MatchReason;
  isHighConfidence: boolean;
  isAmbiguous: boolean;
  suggestions: BrandSuggestion[];
} {
  const result = matchBrand(brandName, undefined, 5, hints);
  const suggestions: BrandSuggestion[] = result.distinctCandidates.slice(0, 5).map((c) => ({
    id: c.drug.id,
    nameEn: c.drug.nameEn,
    nameBn: c.drug.nameBn,
    generic: c.drug.generic,
    strength: c.drug.strength,
    form: c.drug.form,
    score: c.score,
  }));
  return {
    matched: result.matched,
    drug: result.bestMatch?.drug,
    score: result.bestMatch?.score,
    matchReason: result.bestMatch?.matchReason,
    isHighConfidence: result.isHighConfidence,
    isAmbiguous: result.isAmbiguous,
    suggestions,
  };
}

/**
 * Checks whether a dosage pattern conforms to recognized medical syntaxes:
 * (e.g. 1+0+1, 1-0-1, 1+1+1, 0+0+1, 1+0+0, 1/2+0+1/2, ½+0+½, OD, BD, TDS, QDS, PRN, etc.)
 */
export function isValidDosagePattern(pattern: string): boolean {
  const normalized = normalizeDigits(pattern.trim().toUpperCase());

  // Check standard numeric slot format: e.g. 1+0+1 or 1-0-1 or 0.5+0+0.5
  const slotPattern = /^(\d+(\.\d+)?|\d+\/\d+)(\+|-)(\d+(\.\d+)?|\d+\/\d+)((\+|-)(\d+(\.\d+)?|\d+\/\d+))?((\+|-)(\d+(\.\d+)?|\d+\/\d+))?$/;
  if (slotPattern.test(normalized)) {
    return true;
  }

  // Standard Latin medical frequency abbreviations
  const knownAbbreviations = [
    'OD',
    'BD',
    'BID',
    'TDS',
    'TID',
    'QDS',
    'QID',
    'HS',
    'PRN',
    'SOS',
    'STAT',
    'ONCE DAILY',
    'TWICE DAILY',
    'THRICE DAILY',
  ];
  if (knownAbbreviations.includes(normalized)) {
    return true;
  }

  return false;
}

/**
 * Runs the full Vision Intake pipeline on a prescription image.
 */
export async function processPrescriptionIntake(
  imageDataUriOrUrl: string,
  options: OcrExtractionOptions = {},
): Promise<PrescriptionIntakeResult> {
  // Step 1: OpenRouter Vision Extraction
  const rawParseResult = await extractPrescriptionVision(imageDataUriOrUrl, options);

  // Validate schema
  const parsed = uploadAndParseResponse.parse(rawParseResult);
  const transcribedNumbers = new Set(extractNumbers(parsed.transcribedText));

  let totalConfidence = 0;
  let hasLowConfidence = false;
  let hasDiscrepancy = false;
  let reviewCount = 0;

  const validatedItems: IntakeItemValidation[] = [];

  // Step 2: Validate each item
  for (const item of parsed.extractedItems) {
    const discrepancyDetails: string[] = [];
    let numericDiscrepancy = false;

    // Check numeric consistency: verify all extracted numbers exist in the raw transcribed text
    const itemNumbers = [
      ...extractNumbers(item.strength),
      ...extractNumbers(item.pattern),
      String(item.durationDays),
      ...(item.pillCount ? [String(item.pillCount)] : []),
    ];

    for (const num of itemNumbers) {
      if (!transcribedNumbers.has(num)) {
        numericDiscrepancy = true;
        discrepancyDetails.push(
          `Extracted number '${num}' in item '${item.brandName}' was not found in raw transcribed text`,
        );
      }
    }

    // Match brand in DGDA database using OCR strength/form hints for disambiguation
    const rawBrandName = item.brandName.trim();
    const brandMatch = matchBrandInDgda(rawBrandName, {
      strength: item.strength,
      form: item.form,
    });
    const isExactMatch =
      brandMatch.matched &&
      Boolean(brandMatch.drug) &&
      (brandMatch.matchReason === 'EXACT_LATIN' ||
        brandMatch.matchReason === 'EXACT_BANGLA' ||
        brandMatch.matchReason === 'ALIAS_MATCH');
    const canAutoCorrect =
      brandMatch.matched &&
      Boolean(brandMatch.drug) &&
      !isExactMatch &&
      brandMatch.isHighConfidence &&
      !brandMatch.isAmbiguous;

    let brandMatchStatus: BrandMatchStatus;
    let resolvedBrandName = rawBrandName;
    let isBrandVerified = false;
    let matchedDrugId: string | undefined;
    let brandSuggestions: BrandSuggestion[] | undefined;

    if (isExactMatch && brandMatch.drug) {
      brandMatchStatus = 'exact';
      resolvedBrandName = brandMatch.drug.nameEn;
      isBrandVerified = true;
      matchedDrugId = brandMatch.drug.id;
    } else if (canAutoCorrect && brandMatch.drug) {
      brandMatchStatus = 'auto_corrected';
      resolvedBrandName = brandMatch.drug.nameEn;
      isBrandVerified = true;
      matchedDrugId = brandMatch.drug.id;
      brandSuggestions = brandMatch.suggestions;
    } else if (brandMatch.matched && brandMatch.suggestions.length > 0) {
      // Ambiguous look-alike or low-confidence fuzzy match: keep AI's text and ask the user
      brandMatchStatus = 'needs_confirmation';
      brandSuggestions = brandMatch.suggestions;
    } else {
      // Not found in DGDA catalog: show what AI understood and ask the user to confirm
      brandMatchStatus = 'unmatched';
    }

    const isPatternValid = isValidDosagePattern(item.pattern);

    // Adjust confidence if issues detected
    let confidence = item.confidence;
    if (numericDiscrepancy) {
      confidence = Math.min(confidence, 0.4);
      hasDiscrepancy = true;
    }
    if (!isBrandVerified) {
      confidence = Math.min(confidence, 0.7);
    }
    if (!isPatternValid) {
      confidence = Math.min(confidence, 0.6);
    }

    const requiresReview =
      confidence < 0.75 || numericDiscrepancy || !isBrandVerified || !isPatternValid;

    if (requiresReview) {
      reviewCount++;
      hasLowConfidence = true;
    }

    totalConfidence += confidence;

    validatedItems.push({
      ...item,
      brandName: resolvedBrandName,
      rawBrandName,
      brandMatchStatus,
      matchedDrugId,
      brandSuggestions,
      genericName:
        item.genericName || (isBrandVerified ? brandMatch.drug?.generic : undefined),
      confidence,
      isBrandVerifiedInDgda: isBrandVerified,
      matchedDgdaDrugId: matchedDrugId,
      isPatternValid,
      numericDiscrepancy,
      discrepancyDetails,
      requiresManualReview: requiresReview,
    });
  }

  const overallConfidence =
    validatedItems.length > 0
      ? Number((totalConfidence / validatedItems.length).toFixed(2))
      : 0;

  return {
    draftPrescriptionId: parsed.draftPrescriptionId,
    transcribedText: parsed.transcribedText,
    extractedItems: validatedItems,
    ...(parsed.clinicalNotes !== undefined ? { clinicalNotes: parsed.clinicalNotes } : {}),
    overallConfidence,
    hasLowConfidenceItems: hasLowConfidence,
    hasNumericDiscrepancies: hasDiscrepancy,
    requiresReviewCount: reviewCount,
  };
}
