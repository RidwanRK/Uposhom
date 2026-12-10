/**
 * Inbound Multi-Agent Router with Deterministic Red-Flag Interceptor & Trace Logging
 *
 * Implements Master Plan Day 5 (Multi-Agent Orchestration & Telemetry):
 * 1. Deterministic Red-Flag Interceptor runs first for zero-latency 999 routing.
 * 2. Handoffs from TriageAgent to specialist agents:
 *    - ScheduleQueryAgent (with read-only dose tools)
 *    - GenericFinderAgent (with DGDA same-ingredient search tool)
 *    - SymptomJournalAgent (empathetic intake consultation)
 *    - EmergencyAgent (999 emergency banner)
 * 3. Captures execution steps, handoffs, tool calls, and latency into AgentTrace objects
 *    to feed the admin trace screen and Hackathon Proposal Page 8 diagram.
 */

import { type AgentTrace, type GenericsResponse, agentTrace } from '@uposhom/shared';
import { checkRedFlagKeywords, type RedFlagCheckResult } from '../guards/redflag-guard.js';
import { classifyInboundIntent, classifyScheduleQuestion } from './triage-agent.js';
import { findGenericAlternatives } from './generic-agent.js';
import { mockDoseFetcher, type DoseEventInfo, type DoseFetcher } from './schedule-agent.js';
import {
  doseContextForModel,
  leftTodayReply,
  nextDoseReply,
  todayDosesReply,
  type ReplyLang,
} from './schedule-reply.js';
import { globalTraceCollector } from '../traces/trace-logger.js';
import { AI_CONFIG } from '../config.js';
import { createOpenRouterClient } from '../client.js';

export interface RouterOptions {
  profileId?: string;
  channel?: 'APP' | 'SMS' | 'VOICE';
  traceId?: string;
  doseFetcher?: DoseFetcher;
  apiKey?: string;
  useLiveModel?: boolean;
  /** The language to answer in: the app's language for a voice query; Bangla (the default) for SMS. */
  lang?: ReplyLang;
  onTrace?: (trace: AgentTrace) => Promise<void> | void;
}

export interface RouterRunResult {
  reply: string;
  targetAgent: string;
  handoffs: Array<{ from: string; to: string }>;
  toolCalls: Array<{ name: string; durationMs: number }>;
  trace: AgentTrace;
  redFlag?: RedFlagCheckResult;
}

const EMERGENCY_REPLY_EN =
  'Emergency warning (call 999): what you describe may be a medical emergency. Call the national ' +
  'emergency number 999 now or go to the nearest hospital emergency department. Do not wait.';

const SYMPTOM_REPLY_EN =
  'I understand you are not feeling well. To note it down properly, please tell me:\n' +
  '1. When did it start?\n' +
  '2. How bad is it (mild / moderate / severe)?\n' +
  '3. Do you have any other symptoms with it?\n' +
  'Your answers will be saved as a summary to show your doctor.';

const WELCOME_REPLY_EN =
  'Welcome to Uposhom. You can ask about your medicine schedule ("When is my next medicine?"), ' +
  'cheaper medicines with the same ingredient ("What is a cheaper alternative to Napa?"), or ' +
  'describe how you feel to note your symptoms.';

function genericFinderReplyEn(result: GenericsResponse | null): string {
  if (!result || result.alternatives.length === 0) {
    return (
      'No medicine with the same ingredient and strength was found in the government register. ' +
      'Please ask your registered doctor about the right alternative.'
    );
  }
  const lines = result.alternatives
    .slice(0, 3)
    .map(
      (alt, idx) =>
        `${idx + 1}. ${alt.nameEn} (${alt.manufacturer}) - about ৳${alt.indicativePrice.toFixed(2)}${alt.savingPercent ? ` (save ~${alt.savingPercent}%)` : ''}`,
    );
  return (
    `Your medicine: ${result.original.nameEn} (${result.original.generic} ${result.original.strength})\n` +
    `Cheaper medicines with the same ingredient:\n${lines.join('\n')}\n\n` +
    'Caution: always check with your doctor or pharmacist before switching medicines.'
  );
}

/** The model's instructions for a free question: the reply language, its limits, and today's doses. */
function generalSystemPrompt(lang: ReplyLang, today: DoseEventInfo[] | null): string {
  const language =
    lang === 'en'
      ? 'Answer politely in clear, concise English.'
      : 'Answer politely in clean, concise Bangla without mixing in foreign words or characters.';
  return (
    `You are Uposhom healthcare assistant. ${language} Do not give medical diagnoses or prescribe new ` +
    'prescription medicines. You cannot mark a medicine as taken or change the schedule; never say you have.\n\n' +
    doseContextForModel(today)
  );
}

/**
 * Executes the multi-agent triage routing workflow with telemetry logging.
 */
export async function runTriageRouter(
  inputMessage: string,
  options: RouterOptions = {},
): Promise<RouterRunResult> {
  const startTime = Date.now();
  const traceId =
    options.traceId || `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const profileId = options.profileId || 'prof-default';
  const doseFetcher = options.doseFetcher || mockDoseFetcher;
  const lang: ReplyLang = options.lang ?? 'bn';

  globalTraceCollector.startTrace(traceId, 'TriageAgent', inputMessage);

  const handoffs: Array<{ from: string; to: string }> = [];
  const toolCalls: Array<{ name: string; durationMs: number }> = [];

  // Step 1: Deterministic 0-Latency Red-Flag Interceptor
  const redFlag = checkRedFlagKeywords(inputMessage);
  if (redFlag.isEmergency) {
    handoffs.push({ from: 'TriageAgent', to: 'EmergencyAgent' });

    const reply =
      lang === 'en'
        ? EMERGENCY_REPLY_EN
        : redFlag.immediateBanglaAlert ||
          `🚨 জরুরি সতর্কতা (জরুরি সেবা ৯৯৯):\n` +
            `আপনার বর্ণিত উপসর্গে সম্ভাব্য সংকটজনক লক্ষণ (${redFlag.matchedKeyword || 'জরুরি লক্ষণ'}) চিহ্নিত হয়েছে।\n` +
            `অবিলম্বে জাতীয় জরুরি সেবা ৯৯৯ নম্বরে ফোন করুন অথবা নিকটস্থ হাসপাতালের জরুরি বিভাগে যোগাযোগ করুন। কোনো ধরনের কালক্ষেপণ করবেন না।`;

    const latencyMs = Date.now() - startTime;
    const trace = globalTraceCollector.finishTrace(
      traceId,
      'EmergencyAgent',
      handoffs,
      toolCalls,
      latencyMs,
      inputMessage,
    );

    if (options.onTrace) {
      await options.onTrace(trace);
    }

    return {
      reply,
      targetAgent: 'EmergencyAgent',
      handoffs,
      toolCalls,
      trace: agentTrace.parse(trace),
      redFlag,
    };
  }

  // Step 2: Classify Inbound Intent
  const classification = classifyInboundIntent(inputMessage);
  let reply: string;
  let finalAgent = classification.targetAgent;

  if (classification.intent === 'SCHEDULE') {
    handoffs.push({ from: 'TriageAgent', to: 'ScheduleQueryAgent' });
    finalAgent = 'ScheduleQueryAgent';

    const toolStart = Date.now();
    const question = classifyScheduleQuestion(inputMessage);
    if (question === 'NEXT') {
      const nextDose = await doseFetcher.getNextDose(profileId);
      toolCalls.push({ name: 'getNextDose', durationMs: Date.now() - toolStart });
      reply = nextDoseReply(nextDose, lang);
    } else {
      const todayDoses = await doseFetcher.getTodayDoses(profileId);
      toolCalls.push({ name: 'getTodayDoses', durationMs: Date.now() - toolStart });
      reply =
        question === 'LEFT' ? leftTodayReply(todayDoses, lang) : todayDosesReply(todayDoses, lang);
    }
  } else if (classification.intent === 'GENERIC_FINDER') {
    handoffs.push({ from: 'TriageAgent', to: 'GenericFinderAgent' });
    finalAgent = 'GenericFinderAgent';

    const toolStart = Date.now();
    // Query alternative using tool
    const altResult = findGenericAlternatives(inputMessage);
    toolCalls.push({ name: 'searchAlternatives', durationMs: Date.now() - toolStart });

    if (lang === 'en') {
      reply = genericFinderReplyEn(altResult);
    } else if (altResult && altResult.alternatives.length > 0) {
      const topAlts = altResult.alternatives.slice(0, 3);
      const altLines = topAlts.map(
        (alt, idx) =>
          `${idx + 1}. ${alt.nameEn} (${alt.manufacturer}) - আনুমানিক মূল্য: ৳${alt.indicativePrice.toFixed(2)}${alt.savingPercent ? ` (সাশ্রয় ~${alt.savingPercent}%)` : ''}`,
      );

      reply =
        `মূল ওষুধ: ${altResult.original.nameEn} (${altResult.original.generic} ${altResult.original.strength})\n` +
        `একই উপাদানের সাশ্রয়ী বিকল্পসমূহ:\n${altLines.join('\n')}\n\n` +
        `সতর্কতা: যেকোনো ওষুধ পরিবর্তনের পূর্বে অবশ্যই আপনার ডাক্তার বা ফার্মাসিস্টের অনুমোদন নিশ্চিত করুন।`;
    } else {
      reply =
        'অনুরোধকৃত ওষুধের একই উপাদান ও মাত্রার বিকল্প সরকারি নিবন্ধিত তালিকায় পাওয়া যায়নি। সঠিক বিকল্পের জন্য অনুগ্রহ করে আপনার রেজিস্টার্ড চিকিৎসকের পরামর্শ নিন।';
    }
  } else if (classification.intent === 'SYMPTOM_JOURNAL') {
    handoffs.push({ from: 'TriageAgent', to: 'SymptomJournalAgent' });
    finalAgent = 'SymptomJournalAgent';

    reply =
      lang === 'en'
        ? SYMPTOM_REPLY_EN
        : 'আপনার শারীরিক সমস্যার কথাটি বুঝতে পেরেছি। এটি সঠিকভাবে লিপিবদ্ধ করতে অনুগ্রহ করে জানান:\n' +
          '১. সমস্যাটি কখন থেকে শুরু হয়েছে?\n' +
          '২. তীব্রতা কেমন (হালকা / মাঝারি / তীব্র)?\n' +
          '৩. এর সাথে অন্য কোনো উপসর্গ আছে কি?\n' +
          'আপনার উত্তরগুলো ডাক্তার দেখানোর সময় উপযোগী সারসংক্ষেপ হিসেবে সংরক্ষণ করা হবে।';
  } else {
    // A free question. The model is told today's doses, so a question about the person's own
    // medicines is answered from their schedule rather than guessed.
    const apiKey = options.apiKey || process.env.OPENROUTER_API_KEY;
    if (options.useLiveModel && apiKey && !apiKey.startsWith('mock-')) {
      let today: DoseEventInfo[] | null = null;
      const toolStart = Date.now();
      try {
        today = await doseFetcher.getTodayDoses(profileId);
        toolCalls.push({ name: 'getTodayDoses', durationMs: Date.now() - toolStart });
      } catch {
        // The model is told it cannot see the schedule, rather than failing the whole answer.
      }
      const systemPrompt = generalSystemPrompt(lang, today);
      const client = createOpenRouterClient(apiKey);
      const candidates = Array.from(
        new Set([AI_CONFIG.models.agentsPrimary, AI_CONFIG.models.agentsFallback]),
      );
      let liveReply = '';
      for (const model of candidates) {
        try {
          const response = await client.chat.completions.create({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: inputMessage },
            ],
          });
          const text = response.choices[0]?.message?.content?.trim() ?? '';
          if (text) {
            liveReply = text;
            break;
          }
        } catch {
          // Try agentsFallback before falling back to canned guidance.
        }
      }
      reply =
        liveReply ||
        (lang === 'en'
          ? WELCOME_REPLY_EN
          : 'উপশম স্বাস্থ্য সহায়তায় আপনাকে স্বাগতম। আপনি ওষুধের শিডিউল, বিকল্প ওষুধ বা শারীরিক লক্ষণ লিপিবদ্ধ করতে প্রশ্ন করতে পারেন।');
    } else {
      reply =
        lang === 'en'
          ? WELCOME_REPLY_EN
          : 'উপশম স্বাস্থ্য সহায়তায় আপনাকে স্বাগতম। আপনি ওষুধের সময়সূচী ("আজকের ওষুধ কখন?"), সাশ্রয়ী বিকল্প ("নাপার বিকল্প কি?"), বা শারীরিক সমস্যা লিপিবদ্ধ করতে পারেন।';
    }
  }

  const latencyMs = Date.now() - startTime;
  const trace = globalTraceCollector.finishTrace(
    traceId,
    finalAgent,
    handoffs,
    toolCalls,
    latencyMs,
    inputMessage,
  );

  if (options.onTrace) {
    await options.onTrace(trace);
  }

  return {
    reply,
    targetAgent: finalAgent,
    handoffs,
    toolCalls,
    trace: agentTrace.parse(trace),
    redFlag: undefined,
  };
}
