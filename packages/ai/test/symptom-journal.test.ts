import { describe, it, expect, beforeEach } from 'vitest';
import { processJournalTurn, clearAllSymptomSessions } from '../src/journaling/symptom-journal.js';
import { chooseNextQuestion, summarizeInterview } from '../src/journaling/symptom-interview.js';
import {
  createDoctorSummary,
  renderDoctorSummaryHtml,
  DOCTOR_SUMMARY_DISCLAIMER_BN,
} from '../src/journaling/doctor-summary.js';
import {
  journalResponse,
  doctorSummary,
  fallbackJournalQuestions,
  MAX_JOURNAL_QUESTIONS,
  MEDICINES_QUESTION,
} from '@uposhom/shared';

describe('AI Symptom Journaling Engine & Clinical Summary', () => {
  beforeEach(() => {
    clearAllSymptomSessions();
    delete process.env['OPENROUTER_API_KEY'];
  });

  const ask = (inputText: string, extra: Partial<Parameters<typeof processJournalTurn>[0]> = {}) =>
    processJournalTurn({ profileId: 'prof-user-1', inputText, channel: 'TEXT', ...extra });

  it('without a model, asks complaint-aware questions from the question bank', async () => {
    const cough = await ask('আমার ৩ দিন ধরে শুকনো কাশি ও হালকা জ্বর হচ্ছে');
    const tummy = await ask('পেট ব্যথা করছে');

    expect(journalResponse.safeParse(cough).success).toBe(true);
    expect(cough.isRedFlag).toBe(false);
    expect(cough.doctorSummaryReady).toBe(false);
    expect(cough.sessionId).toBeDefined();
    expect(cough.questionIndex).toBe(1);
    expect(cough.collectedSlots?.chiefComplaint).toContain('শুকনো কাশি ও হালকা জ্বর');
    // It already says when it started, so the first question is about the fever, not the onset.
    expect(cough.nextQuestion).toBe(
      fallbackJournalQuestions(cough.collectedSlots!.chiefComplaint!)[0]?.question,
    );
    expect(cough.nextQuestion).not.toContain('কবে থেকে');
    // Different problems get different questions.
    expect(tummy.nextQuestion).not.toBe(cough.nextQuestion);
    expect(cough.questionTotal).toBeLessThanOrEqual(MAX_JOURNAL_QUESTIONS);
  });

  it('records every question and answer, in order, and ends with a summary', async () => {
    let turn = await ask('আমার মাথা ব্যথা করছে');
    const sessionId = turn.sessionId!;
    const asked: string[] = [];
    let n = 0;
    while (!turn.doctorSummaryReady && n < MAX_JOURNAL_QUESTIONS + 1) {
      asked.push(turn.nextQuestion!);
      n += 1;
      turn = await ask(n === 2 ? '' : `উত্তর নম্বর ${n} এখানে লেখা`, {
        sessionId,
        skip: n === 2,
      });
    }

    expect(turn.doctorSummaryReady).toBe(true);
    expect(turn.nextQuestion).toBeNull();
    const sum = turn.summary!;
    expect(doctorSummary.safeParse(sum).success).toBe(true);
    expect(sum.symptoms).toBe('আমার মাথা ব্যথা করছে');
    expect(sum.qa?.map((q) => q.question)).toEqual(asked);
    expect(sum.qa?.[0]?.answer).toBe('উত্তর নম্বর 1 এখানে লেখা');
    expect(sum.qa?.[1]?.answer).toBeNull(); // skipped
    expect(sum.qa!.length).toBeLessThanOrEqual(MAX_JOURNAL_QUESTIONS);
    // The question bank always asks about medicines last.
    expect(asked.at(-1)).toBe(MEDICINES_QUESTION.question);
    expect(sum.currentMedicines).toEqual([`উত্তর নম্বর ${asked.length} এখানে লেখা`]);
  });

  it('allows skipping optional follow-up questions', async () => {
    let turn = await ask('পেট ব্যথা করছে');
    const first = turn.nextQuestion;
    turn = await ask('', { sessionId: turn.sessionId!, skip: true });

    expect(turn.questionIndex).toBe(2);
    expect(turn.nextQuestion).not.toBe(first);
    expect(Object.values(turn.collectedSlots ?? {})).toContain('উল্লেখ করা হয়নি');
  });

  it('with a model, asks what the model chooses and lets it finish early', async () => {
    const calls: string[] = [];
    const chat = async (system: string, user: string) => {
      calls.push(user);
      if (system.includes('structured history')) {
        return JSON.stringify({
          symptoms: 'চার দিন ধরে কফসহ কাশি',
          onset: 'চার দিন আগে',
          severity: 'মাঝারি',
          associated: 'রাতে জ্বর',
          currentMedicines: ['নাপা'],
        });
      }
      const answered = (user.match(/\n\d+\. Q:/g) ?? []).length;
      const plan = [
        { question: 'কফের রং কেমন? কখনো রক্ত এসেছে কি?', slot: 'other' },
        { question: 'রাতে কি জ্বর আসে?', slot: 'associated' },
        { question: 'এখন কোনো ওষুধ খাচ্ছেন কি?', slot: 'currentMedicines' },
      ];
      if (answered >= plan.length)
        return '```json\n{"done": true, "question": "", "remaining": []}\n```';
      return JSON.stringify({
        done: false,
        ...plan[answered],
        remaining: plan.slice(answered + 1),
      });
    };

    let turn = await processJournalTurn(
      { profileId: 'p', inputText: 'চার দিন ধরে কাশি, কফ উঠছে', channel: 'VOICE' },
      { chat },
    );
    expect(turn.nextQuestion).toBe('কফের রং কেমন? কখনো রক্ত এসেছে কি?');
    expect(turn.questionTotal).toBe(3);
    for (const a of ['হলুদ কফ, রক্ত নেই', 'হ্যাঁ, রাতে জ্বর আসে', 'নাপা খাচ্ছি']) {
      turn = await processJournalTurn(
        { profileId: 'p', inputText: a, channel: 'TEXT', sessionId: turn.sessionId! },
        { chat },
      );
    }
    expect(turn.doctorSummaryReady).toBe(true);
    expect(turn.summary?.qa).toEqual([
      { question: 'কফের রং কেমন? কখনো রক্ত এসেছে কি?', answer: 'হলুদ কফ, রক্ত নেই' },
      { question: 'রাতে কি জ্বর আসে?', answer: 'হ্যাঁ, রাতে জ্বর আসে' },
      { question: 'এখন কোনো ওষুধ খাচ্ছেন কি?', answer: 'নাপা খাচ্ছি' },
    ]);
    expect(turn.summary?.severity).toBe('মাঝারি');
    expect(turn.summary?.currentMedicines).toEqual(['নাপা']);
    // The model sees the whole history every turn.
    expect(calls.at(-2)).toContain('হ্যাঁ, রাতে জ্বর আসে');
  });

  it('falls back to the question bank when the model fails, and never asks more than ten', async () => {
    const chat = async () => {
      throw new Error('timeout');
    };
    let turn = await processJournalTurn(
      { profileId: 'p', inputText: 'জ্বর, কাশি, মাথাব্যথা, পেট ব্যথা আর বমি', channel: 'TEXT' },
      { chat },
    );
    expect(turn.nextQuestion).toBeTruthy();
    let asked = 0;
    while (!turn.doctorSummaryReady) {
      asked += 1;
      turn = await processJournalTurn(
        { profileId: 'p', inputText: 'জানি না', channel: 'TEXT', sessionId: turn.sessionId! },
        { chat },
      );
    }
    expect(asked).toBeLessThanOrEqual(MAX_JOURNAL_QUESTIONS);
    expect(turn.summary?.qa?.length).toBe(asked);
  });

  it('does not end before three answers or before asking about medicines', async () => {
    const chat = async (system: string) =>
      system.includes('structured history')
        ? '{}'
        : JSON.stringify({ done: true, question: '', remaining: [] });
    let turn = await processJournalTurn(
      { profileId: 'p', inputText: 'গা চুলকাচ্ছে, লাল দানা উঠেছে', channel: 'TEXT' },
      { chat },
    );
    const asked: string[] = [turn.nextQuestion!];
    while (!turn.doctorSummaryReady) {
      turn = await processJournalTurn(
        { profileId: 'p', inputText: 'দুই দিন', channel: 'TEXT', sessionId: turn.sessionId! },
        { chat },
      );
      if (turn.nextQuestion) asked.push(turn.nextQuestion);
    }
    expect(asked.length).toBe(4); // three from the bank, then medicines
    expect(asked.at(-1)).toBe(MEDICINES_QUESTION.question);
    // '{}' is not a usable summary: the plain one is used.
    expect(turn.summary?.symptoms).toBe('গা চুলকাচ্ছে, লাল দানা উঠেছে');
  });

  it('throws away a model summary that carries a number the person never said', async () => {
    const answered = [
      { question: 'জ্বর মেপেছেন?', slot: 'severity' as const, answer: 'হ্যাঁ, ১০২ উঠেছিল' },
    ];
    const ok = await summarizeInterview('জ্বর', answered, {
      chat: async () =>
        JSON.stringify({ symptoms: 'জ্বর', severity: '১০২ ডিগ্রি', currentMedicines: [] }),
    });
    expect(ok.severity).toBe('১০২ ডিগ্রি');
    const made_up = await summarizeInterview('জ্বর', answered, {
      chat: async () =>
        JSON.stringify({ symptoms: 'জ্বর', severity: '১০৪ ডিগ্রি', currentMedicines: [] }),
    });
    expect(made_up.severity).toBe('জ্বর মেপেছেন? — হ্যাঁ, ১০২ উঠেছিল');
  });

  it('drops model questions that are not Bangla or were already asked', async () => {
    const step = await chooseNextQuestion(
      'মাথা ব্যথা',
      [{ question: 'কবে থেকে?', slot: 'onset', answer: 'কাল থেকে' }],
      {
        chat: async () =>
          JSON.stringify({
            done: false,
            question: 'কবে থেকে?',
            remaining: [
              { question: 'How bad is it?' },
              { question: 'ব্যথা কোথায়?', slot: 'nonsense' },
            ],
          }),
      },
    ).catch((e: Error) => e);
    expect(step).toBeInstanceOf(Error); // the only question was a repeat

    const step2 = await chooseNextQuestion('মাথা ব্যথা', [], {
      chat: async () =>
        JSON.stringify({
          done: false,
          question: 'ব্যথা কোথায়?',
          slot: 'other',
          remaining: [{ question: 'How bad is it?' }, { question: 'কতটা তীব্র?', slot: 'nonsense' }],
        }),
    });
    expect(step2.next).toEqual({ question: 'ব্যথা কোথায়?', slot: 'other' });
    expect(step2.remaining).toEqual([{ question: 'কতটা তীব্র?', slot: 'other' }]);
  });

  it('aborts intake immediately upon detecting red-flag emergency keywords', async () => {
    // Initial benign turn
    const turn1 = await processJournalTurn({
      profileId: 'prof-user-1',
      inputText: 'শরীর খারাপ লাগছে',
      channel: 'TEXT',
    });

    // Second turn with emergency chest pain
    const turn2 = await processJournalTurn({
      profileId: 'prof-user-1',
      sessionId: turn1.sessionId,
      inputText: 'এখন আমার বুকে তীব্র ব্যথা শুরু হয়েছে এবং দম আটকে আসছে',
      channel: 'TEXT',
    });

    expect(turn2.isRedFlag).toBe(true);
    expect(turn2.emergencyDial).toBe('999');
    expect(turn2.alertMessage).toContain('৯৯৯');
    expect(turn2.doctorSummaryReady).toBe(false);
  });

  it('renders a complete, professional HTML consultation summary document', () => {
    const summary = createDoctorSummary({
      symptoms: 'তীব্র শুকনো কাশি ও রাতে শ্বাসকষ্ট',
      onset: '৪ দিন আগে',
      duration: 'রাতের বেলা বাড়ে',
      severity: 'মাঝারি (Moderate)',
      triggers: 'ধুলোবালি ও ঠান্ডা বাতাস',
      associated: 'হালকা জ্বর ও দুর্বলতা',
      currentMedicines: ['Tab. Napa 500mg (SOS)', 'Cap. Seclo 20mg'],
      recentPrescriptions: ['Zithrox 500mg', 'Respihaler 100mcg'],
    });

    const html = renderDoctorSummaryHtml(summary, {
      profileName: 'মো: আব্দুল করিম',
      age: 62,
      gender: 'MALE',
      circleName: 'করিম পরিবার',
    });

    expect(html).toContain('উপশম (Uposhom)');
    expect(html).toContain('মো: আব্দুল করিম');
    expect(html).toContain('বয়স: 62 বছর');
    expect(html).toContain('তীব্র শুকনো কাশি ও রাতে শ্বাসকষ্ট');
    expect(html).toContain('Tab. Napa 500mg (SOS)');
    expect(html).toContain(DOCTOR_SUMMARY_DISCLAIMER_BN);
  });
});
