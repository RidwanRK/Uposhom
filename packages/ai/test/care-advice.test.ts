import { beforeEach, describe, expect, it } from 'vitest';
import { CARE_HISTORY_DAYS, careAdvice, departmentFromText, moreUrgent } from '@uposhom/shared';
import {
  adviseCare,
  careFloor,
  ruleBasedCare,
  symptomDays,
  type CareContext,
} from '../src/journaling/care-advice.js';
import type { AnsweredQuestion } from '../src/journaling/symptom-interview.js';
import { clearAllSymptomSessions, processJournalTurn } from '../src/journaling/symptom-journal.js';

const ctx = (over: Partial<CareContext> = {}): CareContext => ({
  today: '2026-12-12',
  history: [],
  ...over,
});
const qa = (answer: string | null, question = 'কতটা কষ্ট হচ্ছে?'): AnsweredQuestion => ({
  question,
  slot: 'severity',
  answer,
});

describe('department keyword rules', () => {
  it('sends each kind of complaint to its department', () => {
    expect(departmentFromText('তিন দিন ধরে কাশি আর কফ')).toBe('CHEST');
    expect(departmentFromText('পেট ব্যথা আর বমি')).toBe('GASTROENTEROLOGY');
    expect(departmentFromText('সারা গায়ে চুলকানি')).toBe('DERMATOLOGY');
    expect(departmentFromText('দাঁতে ব্যথা')).toBe('DENTAL');
    expect(departmentFromText('My knee hurts when I walk')).toBe('ORTHOPAEDICS');
    expect(departmentFromText('মাসিক অনিয়মিত')).toBe('GYNAECOLOGY');
  });

  it('matches words, not pieces of other words', () => {
    // "চুলকানি" (itching) has "কান" (ear) inside it; "heart" has "ear".
    expect(departmentFromText('হাতে চুলকানি')).toBe('DERMATOLOGY');
    expect(departmentFromText('কানে ব্যথা')).toBe('ENT');
    expect(departmentFromText('my heart is racing')).toBe('CARDIOLOGY');
    expect(departmentFromText('pain in my ears')).toBe('ENT');
    expect(departmentFromText('বাতাসে ধুলা লাগলে মাথা ব্যথা')).toBe('MEDICINE');
    expect(departmentFromText('loose motions and vomiting')).toBe('GASTROENTEROLOGY');
  });

  it('sends fever, headache or anything unclear to the general physician', () => {
    expect(departmentFromText('জ্বর আর মাথাব্যথা')).toBe('MEDICINE');
    expect(departmentFromText('শরীর খুব দুর্বল লাগে')).toBe('MEDICINE');
  });

  it('takes the more urgent of two levels', () => {
    expect(moreUrgent('WATCH', 'ROUTINE')).toBe('ROUTINE');
    expect(moreUrgent('SOON', 'ROUTINE')).toBe('SOON');
  });
});

describe('care floors', () => {
  it('a single mild entry only needs watching', () => {
    expect(careFloor('হালকা কাশি', ctx())).toBe('WATCH');
  });

  it('symptoms on three separate days mean a doctor, counting today once', () => {
    const history = [
      { day: '2026-12-05', symptoms: 'কাশি', redFlag: false },
      { day: '2026-12-09', symptoms: 'কাশি', redFlag: false },
      { day: '2026-12-09', symptoms: 'কাশি আবার', redFlag: false },
    ];
    expect(symptomDays(ctx({ history }))).toBe(3);
    expect(careFloor('হালকা কাশি', ctx({ history }))).toBe('ROUTINE');
    // Two entries earlier today and this one are still one day.
    const sameDay = [{ day: '2026-12-12', symptoms: 'কাশি', redFlag: false }];
    expect(symptomDays(ctx({ history: sameDay }))).toBe(1);
  });

  it('an emergency warning in the last two weeks means a doctor soon', () => {
    const history = [{ day: '2026-12-10', symptoms: 'শ্বাসকষ্ট', redFlag: true }];
    expect(careFloor('হালকা কাশি', ctx({ history }))).toBe('SOON');
  });

  it('very young, old, severe or long-lasting means a doctor', () => {
    expect(careFloor('কাশি', ctx({ ageYears: 3 }))).toBe('ROUTINE');
    expect(careFloor('কাশি', ctx({ ageYears: 70 }))).toBe('ROUTINE');
    expect(careFloor('কাশি, খুব বেশি কষ্ট', ctx())).toBe('ROUTINE');
    expect(careFloor('দুই সপ্তাহ ধরে কাশি', ctx())).toBe('ROUTINE');
    // A period ("মাসিক") is not a month.
    expect(careFloor('মাসিকের সময় ব্যথা', ctx())).toBe('WATCH');
  });

  it('only what the person said counts, not the choices in the question', () => {
    const asked = qa('হালকা', 'কষ্টটা কতটা বেশি—হালকা, মাঝারি, নাকি খুব বেশি?');
    expect(ruleBasedCare('কাশি', [asked], ctx()).urgency).toBe('WATCH');
  });
});

describe('rule-based advice', () => {
  it('names a department and how soon, without a model', () => {
    const advice = ruleBasedCare('তিন দিন ধরে কাশি', [qa('মাঝারি')], ctx());
    expect(careAdvice.parse(advice)).toEqual({
      urgency: 'WATCH',
      department: 'CHEST',
      symptomDays: 1,
      windowDays: CARE_HISTORY_DAYS,
      source: 'RULES',
    });
  });

  it('a child sees the child specialist first, the organ specialist second', () => {
    const advice = ruleBasedCare('কাশি আর কফ', [], ctx({ ageYears: 6 }));
    expect(advice.department).toBe('PAEDIATRICS');
    expect(advice.alsoDepartment).toBe('CHEST');
    // Teeth and eyes go straight to their own specialist.
    expect(ruleBasedCare('দাঁতে ব্যথা', [], ctx({ ageYears: 6 })).department).toBe('DENTAL');
  });

  describe('when today is too general to name a department', () => {
    const entry = (day: string, symptoms: string) => ({ day, symptoms, redFlag: false });
    const stomach = [
      entry('2026-12-09', 'পেট ব্যথা'),
      entry('2026-12-10', 'বমি বমি ভাব আর পেট ব্যথা'),
    ];

    it('uses what kept coming back on earlier days', () => {
      expect(ruleBasedCare('শরীর দুর্বল', [], ctx({ history: stomach }))).toMatchObject({
        department: 'GASTROENTEROLOGY',
        urgency: 'ROUTINE',
        symptomDays: 3,
      });
      const dizzy = [entry('2026-12-08', 'মাথা ঘোরা'), entry('2026-12-11', 'হাত অবশ লাগে')];
      expect(ruleBasedCare('শরীর দুর্বল', [], ctx({ history: dizzy })).department).toBe('NEUROLOGY');
    });

    it('needs two separate days, not two entries on one day', () => {
      const oneDay = [entry('2026-12-10', 'পেট ব্যথা'), entry('2026-12-10', 'বমি')];
      expect(ruleBasedCare('শরীর দুর্বল', [], ctx({ history: oneDay })).department).toBe('MEDICINE');
    });

    it('a tie goes to the more recent problem', () => {
      const history = [...stomach, entry('2026-12-07', 'কাশি'), entry('2026-12-11', 'কাশি')];
      expect(ruleBasedCare('শরীর দুর্বল', [], ctx({ history })).department).toBe('CHEST');
    });

    it('a clear complaint today still wins over the history', () => {
      expect(ruleBasedCare('দাঁতে ব্যথা', [], ctx({ history: stomach })).department).toBe('DENTAL');
    });
  });
});

describe('model advice', () => {
  const reply = (o: Record<string, unknown>) => async () => JSON.stringify(o);
  const history = [
    { day: '2026-12-04', symptoms: 'পেট ব্যথা', redFlag: false },
    { day: '2026-12-08', symptoms: 'পেট ব্যথা ও বমি', severity: 'মাঝারি', redFlag: false },
  ];

  it('uses the department the model chooses, and its reasons', async () => {
    let seen = '';
    const advice = await adviseCare('পেট ব্যথা', [qa('মাঝারি')], ctx({ history }), {
      chat: async (_system, user) => {
        seen = user;
        return JSON.stringify({
          department: 'GASTROENTEROLOGY',
          alsoDepartment: 'MEDICINE',
          urgency: 'ROUTINE',
          reasonBn: 'পেটের ব্যথা কয়েক দিন ধরে বারবার হচ্ছে; পরিপাকতন্ত্রের ডাক্তার এ ধরনের সমস্যা দেখেন।',
          reasonEn: 'The stomach pain keeps coming back; a stomach doctor deals with this.',
        });
      },
    });
    expect(careAdvice.parse(advice)).toMatchObject({
      department: 'GASTROENTEROLOGY',
      alsoDepartment: 'MEDICINE',
      urgency: 'ROUTINE',
      symptomDays: 3,
      source: 'AI',
    });
    expect(advice.reasonBn).toContain('পরিপাকতন্ত্রের');
    // The model reads the earlier days, not just today.
    expect(seen).toContain('2026-12-08: পেট ব্যথা ও বমি');
    expect(seen).toContain('today included: 3');
  });

  it('cannot lower the urgency below the floors', async () => {
    const advice = await adviseCare('পেট ব্যথা', [], ctx({ history }), {
      chat: reply({ department: 'GASTROENTEROLOGY', urgency: 'WATCH' }),
    });
    expect(advice.urgency).toBe('ROUTINE');
  });

  it('drops a reason that reads like a diagnosis or carries an invented number', async () => {
    const diagnosis = await adviseCare('পেট ব্যথা', [], ctx(), {
      chat: reply({
        department: 'GASTROENTEROLOGY',
        urgency: 'WATCH',
        reasonBn: 'এটি সম্ভবত গ্যাস্ট্রিকের সমস্যা।',
        reasonEn: 'This could be an ulcer.',
      }),
    });
    expect(diagnosis.department).toBe('GASTROENTEROLOGY');
    expect(diagnosis.reasonBn).toBeUndefined();
    expect(diagnosis.reasonEn).toBeUndefined();

    const invented = await adviseCare('পেট ব্যথা', [], ctx(), {
      chat: reply({
        department: 'GASTROENTEROLOGY',
        urgency: 'WATCH',
        reasonEn: 'Pain for 10 days needs a stomach doctor.',
      }),
    });
    expect(invented.reasonEn).toBeUndefined();
  });

  it('turns a child to the child specialist even if the model does not', async () => {
    const advice = await adviseCare('জ্বর', [], ctx({ ageYears: 4 }), {
      chat: reply({ department: 'MEDICINE', urgency: 'WATCH' }),
    });
    expect(advice.department).toBe('PAEDIATRICS');
  });

  it('falls back to the rules on a bad reply or a failed call', async () => {
    const bad = await adviseCare('কাশি', [], ctx(), {
      chat: reply({ department: 'CARDIO', urgency: 'NOW' }),
    });
    expect(bad).toMatchObject({ department: 'CHEST', source: 'RULES' });
    const failed = await adviseCare('কাশি', [], ctx(), {
      chat: async () => {
        throw new Error('timeout');
      },
    });
    expect(failed.source).toBe('RULES');
  });
});

describe('in the journal', () => {
  beforeEach(() => {
    clearAllSymptomSessions();
    delete process.env['OPENROUTER_API_KEY'];
  });

  it('a finished journal carries the advice, from the earlier days too', async () => {
    let loads = 0;
    const context = {
      loadCareContext: async () => {
        loads += 1;
        return ctx({
          history: [
            { day: '2026-12-02', symptoms: 'কাশি', redFlag: false },
            { day: '2026-12-07', symptoms: 'কাশি', redFlag: false },
          ],
        });
      },
    };
    let turn = await processJournalTurn(
      { profileId: 'p', inputText: 'আবার কাশি হচ্ছে', channel: 'TEXT' },
      {},
      context,
    );
    for (let i = 0; i < 11 && !turn.doctorSummaryReady; i++) {
      turn = await processJournalTurn(
        { profileId: 'p', inputText: 'হ্যাঁ', channel: 'TEXT', sessionId: turn.sessionId! },
        {},
        context,
      );
    }
    expect(turn.doctorSummaryReady).toBe(true);
    // Loaded once, at the end, not on every question.
    expect(loads).toBe(1);
    expect(turn.summary?.care).toMatchObject({
      department: 'CHEST',
      urgency: 'ROUTINE',
      symptomDays: 3,
    });
  });

  it('still advises from this journal alone when the history cannot be loaded', async () => {
    const context = {
      loadCareContext: async (): Promise<CareContext> => {
        throw new Error('db down');
      },
    };
    let turn = await processJournalTurn(
      { profileId: 'p', inputText: 'দাঁতে ব্যথা', channel: 'TEXT' },
      {},
      context,
    );
    for (let i = 0; i < 11 && !turn.doctorSummaryReady; i++) {
      turn = await processJournalTurn(
        { profileId: 'p', inputText: 'হ্যাঁ', channel: 'TEXT', sessionId: turn.sessionId! },
        {},
        context,
      );
    }
    expect(turn.summary?.care).toMatchObject({ department: 'DENTAL', symptomDays: 1 });
  });
});
