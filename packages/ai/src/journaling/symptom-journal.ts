/**
 * Multi-Turn Symptom Journaling Engine with Deterministic Red-Flag Guard
 *
 * Implements Master Plan section 5 (AI-guided Symptom Journaling):
 * - The person describes the problem by voice or text. The AI then asks the follow-up questions a
 *   doctor would ask for that complaint, one at a time, at most MAX_JOURNAL_QUESTIONS, adapting to
 *   each answer (symptom-interview.ts). Without a model it uses the complaint-aware question bank.
 * - Non-LLM Boundary: checkRedFlagKeywords runs first on every turn for 0-latency 999 routing.
 * - Every question and answer is kept, in order, in the DoctorSummary (`qa`), alongside the summary
 *   fields: chiefComplaint, onset, duration, severity, triggers, associated, currentMedicines.
 * - A finished journal also says which department to see and how soon (`care`, care-advice.ts),
 *   from this interview and the person's earlier days of entries. It is made alongside the summary,
 *   so the last turn takes no longer.
 * - Safety Invariant: Never diagnoses, prescribes, or claims unverified medical judgments.
 */

import {
  type JournalBody,
  type JournalResponse,
  type DoctorSummary,
  type PlannedQuestion,
  MAX_JOURNAL_QUESTIONS,
  MEDICINES_QUESTION,
  fallbackJournalQuestions,
  journalResponse,
} from '@uposhom/shared';
import { checkRedFlagKeywords } from '../guards/redflag-guard.js';
import { type CareContext, adviseCare } from './care-advice.js';
import {
  type AnsweredQuestion,
  type InterviewOptions,
  type InterviewSummaryFields,
  chooseNextQuestion,
  interviewModelAvailable,
  summarizeInterview,
} from './symptom-interview.js';

export interface SymptomSession {
  sessionId: string;
  profileId: string;
  channel: 'TEXT' | 'VOICE';
  complaint: string;
  /** Every question asked so far, with its answer, in order. */
  answered: AnsweredQuestion[];
  /** The question on the person's screen now. */
  pending: PlannedQuestion | null;
  /** What to ask next if the model cannot be reached: its last plan, or the question bank. */
  plan: PlannedQuestion[];
  createdAt: number;
  updatedAt: number;
}

/** Fewer answered questions than this and the model's "done" is not taken. */
const MIN_ANSWERED_BEFORE_DONE = 3;
/** A journal nobody answered for this long is forgotten. */
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const SKIPPED_BN = 'উল্লেখ করা হয়নি';

// Session store for active journaling consultations (in-memory with TTL)
const activeSessions = new Map<string, SymptomSession>();

/**
 * Resets or clears stored sessions (useful for tests).
 */
export function clearAllSymptomSessions(): void {
  activeSessions.clear();
}

/**
 * Retrieves an active session by ID.
 */
export function getSymptomSession(sessionId: string): SymptomSession | undefined {
  return activeSessions.get(sessionId);
}

function pruneSessions(now: number): void {
  for (const [id, s] of activeSessions) {
    if (now - s.updatedAt > SESSION_TTL_MS) activeSessions.delete(id);
  }
}

/** The answers so far by summary field, for symptom_logs and the red-flag record. */
function collectedSlots(session: SymptomSession): Record<string, string> {
  const slots: Record<string, string> = { chiefComplaint: session.complaint };
  for (const a of session.answered) {
    const v = a.answer ?? SKIPPED_BN;
    slots[a.slot] = slots[a.slot] ? `${slots[a.slot]}; ${v}` : v;
  }
  return slots;
}

/**
 * The next question when the model is not used or failed: its last plan first, then the question
 * bank, leaving out any question already asked and any field already asked about.
 */
function nextFromPlan(session: SymptomSession): PlannedQuestion | null {
  const asked = new Set(session.answered.map((a) => a.question));
  const askedSlots = new Set(session.answered.map((a) => a.slot));
  while (session.plan.length) {
    const q = session.plan.shift()!;
    if (!asked.has(q.question)) return q;
  }
  const bank = fallbackJournalQuestions(session.complaint).filter(
    (q) => !asked.has(q.question) && (q.slot === 'other' || !askedSlots.has(q.slot)),
  );
  const q = bank.shift() ?? null;
  session.plan = bank;
  return q;
}

/** Picks the next question, or `null` when the journal is complete. */
async function decideNext(
  session: SymptomSession,
  opts: InterviewOptions,
): Promise<PlannedQuestion | null> {
  const n = session.answered.length;
  if (n >= MAX_JOURNAL_QUESTIONS) return null;

  const askedMedicines = session.answered.some((a) => a.slot === 'currentMedicines');
  const finishOrMedicines = () => (askedMedicines ? null : MEDICINES_QUESTION);

  if (interviewModelAvailable(opts)) {
    try {
      const step = await chooseNextQuestion(session.complaint, session.answered, opts);
      if (step.done && n >= MIN_ANSWERED_BEFORE_DONE) return finishOrMedicines();
      if (step.next) {
        session.plan = step.remaining;
        return step.next;
      }
    } catch {
      // fall through to the plan / question bank
    }
  }

  const q = nextFromPlan(session);
  if (q) return q;
  return finishOrMedicines();
}

function buildSummary(fields: InterviewSummaryFields, answered: AnsweredQuestion[]): DoctorSummary {
  return {
    id: `doc-sum-${Date.now()}`,
    symptoms: fields.symptoms,
    onset: fields.onset,
    duration: fields.duration,
    severity: fields.severity,
    triggers: fields.triggers,
    associated: fields.associated,
    currentMedicines: fields.currentMedicines,
    recentPrescriptions: [],
    createdAt: new Date().toISOString(),
    qa: answered.map((a) => ({ question: a.question, answer: a.answer })),
  };
}

export interface JournalContext {
  /**
   * The person's earlier entries and age, for the department advice. Called only when the journal
   * finishes; if it fails, the advice is made from this journal alone.
   */
  loadCareContext?: () => Promise<CareContext>;
}

/** The care context, or this journal alone when it cannot be loaded. */
async function careContext(context: JournalContext): Promise<CareContext> {
  try {
    return (await context.loadCareContext?.()) ?? { today: '', history: [] };
  } catch {
    return { today: '', history: [] };
  }
}

/**
 * Executes a turn in the AI-guided symptom journaling flow.
 */
export async function processJournalTurn(
  body: JournalBody,
  opts: InterviewOptions = {},
  context: JournalContext = {},
): Promise<JournalResponse> {
  const { profileId, inputText, channel, skip } = body;
  const now = Date.now();
  pruneSessions(now);
  const existing = body.sessionId ? activeSessions.get(body.sessionId) : undefined;

  // Step 1: 0-Latency Red-Flag Interceptor
  const redFlag = checkRedFlagKeywords(inputText);
  if (redFlag.isEmergency) {
    const slots = existing ? collectedSlots(existing) : { chiefComplaint: inputText.trim() };
    if (body.sessionId) activeSessions.delete(body.sessionId);
    const response: JournalResponse = {
      isRedFlag: true,
      alertMessage:
        redFlag.immediateBanglaAlert ||
        `🚨 জরুরি সতর্কতা: আপনার বর্ণনায় বিপজ্জনক লক্ষণ (${redFlag.matchedKeyword || 'সংকটজনক অবস্থা'}) চিহ্নিত হয়েছে। অবিলম্বে ৯৯৯ এ কল করুন অথবা নিকটস্থ হাসপাতালে যান।`,
      emergencyDial: '999',
      collectedSlots: slots,
      doctorSummaryReady: false,
    };
    return journalResponse.parse(response);
  }

  // Step 2: Retrieve or initialize session
  let session: SymptomSession;
  if (existing) {
    session = existing;
    session.updatedAt = now;
    // Step 3: the answer to the question on screen (or a skip) is recorded as given.
    if (session.pending) {
      const answer = skip ? null : inputText.trim() || null;
      session.answered.push({ ...session.pending, answer });
      session.pending = null;
    }
  } else {
    const sessionId = body.sessionId || `sess-sym-${now}-${Math.random().toString(36).slice(2, 7)}`;
    session = {
      sessionId,
      profileId,
      channel,
      complaint: inputText.trim(),
      answered: [],
      pending: null,
      plan: [],
      createdAt: now,
      updatedAt: now,
    };
    activeSessions.set(sessionId, session);
  }
  // A voice answer anywhere makes it a voice journal.
  if (channel === 'VOICE') session.channel = 'VOICE';

  // Step 4: the next doctor-style question, if the history is not complete yet
  const next = await decideNext(session, opts);
  if (next) {
    session.pending = next;
    const questionIndex = session.answered.length + 1;
    const response: JournalResponse = {
      isRedFlag: false,
      sessionId: session.sessionId,
      collectedSlots: collectedSlots(session),
      doctorSummaryReady: false,
      nextQuestion: next.question,
      questionIndex,
      questionTotal: Math.min(MAX_JOURNAL_QUESTIONS, questionIndex + session.plan.length),
    };
    return journalResponse.parse(response);
  }

  // Step 5: complete: the doctor summary, with every question and answer, and which doctor to see
  const [fields, care] = await Promise.all([
    summarizeInterview(session.complaint, session.answered, opts),
    careContext(context).then((ctx) =>
      adviseCare(session.complaint, session.answered, ctx, opts),
    ),
  ]);
  const summary = { ...buildSummary(fields, session.answered), care };
  const response: JournalResponse = {
    isRedFlag: false,
    sessionId: session.sessionId,
    collectedSlots: collectedSlots(session),
    doctorSummaryReady: true,
    nextQuestion: null,
    questionIndex: session.answered.length,
    questionTotal: session.answered.length,
    summary,
  };

  // Clean up completed session
  activeSessions.delete(session.sessionId);

  return journalResponse.parse(response);
}
