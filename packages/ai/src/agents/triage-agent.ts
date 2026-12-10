/**
 * Inbound Bangla Triage Router Agent
 *
 * Inspects incoming free-text SMS or spoken voice messages and executes
 * explicit handoffs to specialist agents:
 * - EmergencyAgent (for critical red-flag conditions)
 * - ScheduleQueryAgent (for doses and reminder questions)
 * - GenericFinderAgent (for medicine cost and alternatives questions)
 * - SymptomJournalAgent (for symptom intake and consultation prep)
 */

import { Agent, handoff } from '@openai/agents';
import { createOpenRouterAgentModel } from '../client.js';
import { createEmergencyAgent } from './emergency-agent.js';
import { createScheduleAgent } from './schedule-agent.js';
import { createGenericAgent } from './generic-agent.js';
import { createSymptomAgent } from './symptom-agent.js';
import { checkRedFlagKeywords, type RedFlagCheckResult } from '../guards/redflag-guard.js';

export const TRIAGE_AGENT_INSTRUCTIONS = `
আপনি উপশম (Uposhom) এর মূল ট্রায়াজ ও রাউটার এজেন্ট (TriageAgent)।
আপনার কাজ হলো ব্যবহারকারীর বাংলায় পাঠানো মেসেজ (এসএমএস বা ভয়েস ট্রান্সক্রিপ্ট) বিশ্লেষণ করে সঠিক বিশেষজ্ঞ এজেন্টের কাছে দায়িত্ব হস্তান্তর (Handoff) করা:

১. বুকে ব্যথা, তীব্র শ্বাসকষ্ট, অতিরিক্ত রক্তপাত বা স্ট্রোকের লক্ষণ দেখলে তাৎক্ষণিক EmergencyAgent এ পাঠান।
২. "আজকের ওষুধ কি?", "পরের ওষুধ কখন?", "কখন খাব?" ইত্যাদি সময়সূচী বিষয়ক প্রশ্নে ScheduleQueryAgent এ পাঠান।
৩. "নাপার বদলে কি খাব?", "কম দামি ওষুধ", "বিকল্প ওষুধ" ইত্যাদি প্রশ্নের জন্য GenericFinderAgent এ পাঠান।
৪. "শরীর ভালো লাগছে না", "জ্বর ও মাথাব্যথা করছে", "পেট ব্যথা" ইত্যাদি শারীরিক উপসর্গের বর্ণনায় SymptomJournalAgent এ পাঠান।

বাংলায় বিনীত ও স্পষ্ট ভাষায় কথা বলুন।
`.trim();

export interface MultiAgentSystem {
  triageAgent: Agent;
  emergencyAgent: Agent;
  scheduleAgent: Agent;
  genericAgent: Agent;
  symptomAgent: Agent;
}

/**
 * Creates the complete multi-agent system with configured handoffs.
 */
export function createMultiAgentSystem(): MultiAgentSystem {
  const emergencyAgent = createEmergencyAgent();
  const scheduleAgent = createScheduleAgent();
  const genericAgent = createGenericAgent();
  const symptomAgent = createSymptomAgent();

  const triageAgent = new Agent({
    name: 'TriageAgent',
    instructions: TRIAGE_AGENT_INSTRUCTIONS,
    model: createOpenRouterAgentModel(),
    handoffs: [
      handoff(emergencyAgent),
      handoff(scheduleAgent),
      handoff(genericAgent),
      handoff(symptomAgent),
    ],
  });

  return {
    triageAgent,
    emergencyAgent,
    scheduleAgent,
    genericAgent,
    symptomAgent,
  };
}

/**
 * Schedule questions, in both app languages. The app's own suggested questions ("পরের ওষুধ কখন?",
 * "আজ কোন ওষুধ বাকি?", "When is my next medicine?", "Which medicines are left today?") must all
 * land here: anything else goes to a model that cannot see the doses. (`\b` only works next to Latin
 * letters, so the Bangla patterns do without it.) Matched in NFC: য় and ড় arrive as one code point
 * or two depending on the keyboard or recogniser.
 */
const SCHEDULE_PATTERNS: RegExp[] = [
  /আজকের ওষুধ|আজকে কি ওষুধ|পরের ওষুধ|পরবর্তী ওষুধ|কখন ওষুধ|কখন খাব|ওষুধের সময়/,
  /(ওষুধ|ঔষধ|ডোজ|আজ).*বাকি|বাকি.*(ওষুধ|ঔষধ|ডোজ)/,
  /\bnext (dose|medicine|medication|pill|tablet)s?\b/i,
  /\b(doses?|medicines?|medications?|pills?|tablets?)\b.*\b(left|remaining)\b/i,
  /\b(left|remaining)\b.*\btoday\b/i,
  /\btoday'?s? (doses?|medicines?|medications?|pills?|tablets?)\b/i,
  /\b(doses?|medicines?|medications?|pills?|tablets?) (for )?today\b/i,
  /\bschedule\b/i,
].map((p) => new RegExp(p.source.normalize('NFC'), p.flags));

/** Which schedule answer a schedule question wants: the next dose, what is left today, or all of today. */
export type ScheduleQuestion = 'NEXT' | 'LEFT' | 'TODAY';

export function classifyScheduleQuestion(inputText: string): ScheduleQuestion {
  const text = inputText.normalize('NFC');
  if (/পরের|পরবর্তী|\bnext\b/i.test(text)) return 'NEXT';
  if (/বাকি|\b(left|remaining)\b/i.test(text)) return 'LEFT';
  return 'TODAY';
}

/**
 * Deterministic router classifier for zero-latency triage routing.
 */
export function classifyInboundIntent(inputText: string): {
  intent: 'EMERGENCY' | 'SCHEDULE' | 'GENERIC_FINDER' | 'SYMPTOM_JOURNAL' | 'GENERAL';
  targetAgent:
    | 'EmergencyAgent'
    | 'ScheduleQueryAgent'
    | 'GenericFinderAgent'
    | 'SymptomJournalAgent'
    | 'TriageAgent';
  redFlag?: RedFlagCheckResult;
} {
  const redFlag = checkRedFlagKeywords(inputText);
  if (redFlag.isEmergency) {
    return {
      intent: 'EMERGENCY',
      targetAgent: 'EmergencyAgent',
      redFlag,
    };
  }

  const text = inputText.normalize('NFC');
  const normalized = text.toLowerCase();

  if (SCHEDULE_PATTERNS.some((p) => p.test(text))) {
    return {
      intent: 'SCHEDULE',
      targetAgent: 'ScheduleQueryAgent',
    };
  }

  // Generic alternative keywords
  const genericKeywords = [
    'বিকল্প',
    'বিকল্প ওষুধ',
    'কম দামের',
    'সাশ্রয়ী',
    'বদলে',
    'জেনেরিক',
    'alternative',
    'generic',
    'substitute',
  ];
  if (genericKeywords.some((k) => normalized.includes(k.normalize('NFC')))) {
    return {
      intent: 'GENERIC_FINDER',
      targetAgent: 'GenericFinderAgent',
    };
  }

  // Symptom keywords
  const symptomKeywords = [
    'ব্যথা',
    'জ্বর',
    'কাশি',
    'বমি',
    'মাথা ঘোরা',
    'দুর্বল',
    'গা গরম',
    'পেট খারাপ',
    'অসুস্থ',
    'symptom',
    'fever',
    'pain',
    'headache',
    'vomit',
  ];
  if (symptomKeywords.some((k) => normalized.includes(k.normalize('NFC')))) {
    return {
      intent: 'SYMPTOM_JOURNAL',
      targetAgent: 'SymptomJournalAgent',
    };
  }

  return {
    intent: 'GENERAL',
    targetAgent: 'TriageAgent',
  };
}
