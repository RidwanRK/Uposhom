import { describe, expect, it } from 'vitest';
import { runTriageRouter } from '../src/agents/router.js';
import type { DoseEventInfo, DoseFetcher } from '../src/agents/schedule-agent.js';
import { classifyInboundIntent, classifyScheduleQuestion } from '../src/agents/triage-agent.js';

/** Doses as the API's fetcher gives them: 24h times, meal codes, a missing strength. */
const DOSES: DoseEventInfo[] = [
  {
    id: 'd1',
    brandName: 'Napa',
    dosageStrength: '500mg',
    dueTimeDhaka: '08:30',
    mealRelation: 'PC',
    isCritical: false,
    status: 'TAKEN',
  },
  {
    id: 'd2',
    brandName: 'Seclo',
    dosageStrength: '',
    dueTimeDhaka: '13:00',
    mealRelation: 'AC',
    isCritical: false,
    status: 'SNOOZED',
  },
  {
    id: 'd3',
    brandName: 'Comet',
    dosageStrength: '500mg',
    dueTimeDhaka: '21:00',
    mealRelation: 'NONE',
    isCritical: true,
    status: 'SCHEDULED',
  },
];

const fetcherOf = (doses: DoseEventInfo[]): DoseFetcher => ({
  getTodayDoses: async () => doses,
  getNextDose: async () =>
    doses.find((d) => d.status === 'SCHEDULED' || d.status === 'SNOOZED') ?? null,
});

const ask = (text: string, lang?: 'bn' | 'en', doses: DoseEventInfo[] = DOSES) =>
  runTriageRouter(text, { doseFetcher: fetcherOf(doses), ...(lang ? { lang } : {}) });

const BANGLA = /[ঀ-৿]/;
/** Stored codes and empty brackets must never be shown or read aloud. */
const RAW = /\b(AC|PC|WITH_MEAL|NONE|SCHEDULED|SNOOZED|TAKEN|MISSED|SKIPPED)\b|\(\)/;

describe('schedule questions', () => {
  it('sends every one of the app’s suggested questions to the schedule', () => {
    const chips: Array<[string, 'NEXT' | 'LEFT']> = [
      ['পরের ওষুধ কখন?', 'NEXT'],
      ['আজ কোন ওষুধ বাকি?', 'LEFT'],
      ['When is my next medicine?', 'NEXT'],
      ['Which medicines are left today?', 'LEFT'],
    ];
    for (const [question, kind] of chips) {
      expect(classifyInboundIntent(question).intent, question).toBe('SCHEDULE');
      expect(classifyScheduleQuestion(question), question).toBe(kind);
    }
    expect(classifyScheduleQuestion('আজকের ওষুধ কি কি?')).toBe('TODAY');
    expect(classifyInboundIntent('Next dose?').intent).toBe('SCHEDULE');
    expect(classifyInboundIntent('আসসালামু আলাইকুম, কেমন আছেন?').intent).toBe('GENERAL');
  });

  it('matches য় whether it arrives as one code point or two', () => {
    for (const ya of ['য়', 'য়']) {
      expect(classifyInboundIntent(`ওষুধের সম${ya} কখন?`).intent).toBe('SCHEDULE');
      expect(classifyInboundIntent(`সাশ্র${ya}ী ওষুধ আছে?`).intent).toBe('GENERIC_FINDER');
    }
  });

  it('answers what is left today with only the doses not yet taken, in words', async () => {
    const result = await ask('আজ কোন ওষুধ বাকি?');
    expect(result.targetAgent).toBe('ScheduleQueryAgent');
    expect(result.toolCalls.map((t) => t.name)).toEqual(['getTodayDoses']);
    expect(result.reply).toBe(
      'আজ আর ২টি ওষুধ বাকি আছে:\n১. Seclo, দুপুর ০১:০০, খাবার আগে\n২. Comet 500mg, রাত ০৯:০০',
    );
    expect(result.reply).not.toMatch(RAW);
  });

  it('answers the next dose in words', async () => {
    const result = await ask('পরের ওষুধ কখন?');
    expect(result.toolCalls.map((t) => t.name)).toEqual(['getNextDose']);
    expect(result.reply).toBe('আপনার পরবর্তী ওষুধ: Seclo, দুপুর ০১:০০, খাবার আগে।');
  });

  it('lists all of today with where each dose stands', async () => {
    const result = await ask('আজকের ওষুধ কি কি?');
    expect(result.reply).toContain('আজকের নির্ধারিত ওষুধের তালিকা:');
    expect(result.reply).toContain('১. Napa 500mg, সকাল ০৮:৩০, খাবার পর (খাওয়া হয়েছে)');
    expect(result.reply).toContain('৩. Comet 500mg, রাত ০৯:০০ (বাকি)');
    expect(result.reply).not.toMatch(RAW);
  });

  it('says so when nothing is left', async () => {
    const allTaken = DOSES.map((d) => ({ ...d, status: 'TAKEN' as const }));
    expect((await ask('আজ কোন ওষুধ বাকি?', 'bn', allTaken)).reply).toBe('আজ আর কোনো ওষুধ বাকি নেই।');
    expect((await ask('Which medicines are left today?', 'en', allTaken)).reply).toBe(
      'No more medicines left today.',
    );
  });

  it('answers in English when the app is in English', async () => {
    expect((await ask('When is my next medicine?', 'en')).reply).toBe(
      'Your next medicine: Seclo, 1:00 PM, before food.',
    );
    expect((await ask('Which medicines are left today?', 'en')).reply).toBe(
      '2 more medicines left today:\n1. Seclo, 1:00 PM, before food\n2. Comet 500mg, 9:00 PM',
    );
    const today = (await ask("What is today's schedule?", 'en')).reply;
    expect(today).toContain('1. Napa 500mg, 8:30 AM, after food (taken)');
    expect(today).not.toMatch(RAW);

    for (const other of ['I have chest pain', 'I have a fever since yesterday', 'Hello']) {
      const reply = (await ask(other, 'en')).reply;
      expect(reply, other).not.toMatch(BANGLA);
    }
    expect((await ask('I have chest pain', 'en')).reply).toContain('999');
  });
});
