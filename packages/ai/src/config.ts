/**
 * OpenRouter, Groq & Agent Model Configurations
 *
 * Model slugs and gateways can be controlled via environment variables:
 * - OPENROUTER_MODEL: Primary model slug used across agents & vision
 * - OPENROUTER_MODEL_AGENTS: Specific model slug override for conversational & specialist agents
 * - OPENROUTER_MODEL_VISION: Specific model slug override for prescription and report vision OCR
 * - OPENROUTER_MODEL_VISION_FALLBACK: Fallback model slug for vision OCR
 * - OPENROUTER_MODEL_FALLBACK: Fallback model slug for conversational agents
 * - OPENROUTER_MODEL_AUDIO: Audio model slug when falling back to OpenRouter STT
 * - GROQ_API_KEY / GROQ_BASE_URL: Dedicated OpenAI-compatible gateway for Whisper Bangla STT
 * - GROQ_MODEL_AUDIO / GROQ_MODEL_AUDIO_FALLBACK: Primary and fallback Groq Whisper models
 */

export const AI_CONFIG = {
  get openRouterBaseUrl(): string {
    return process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
  },
  get openRouterApiKey(): string {
    return process.env.OPENROUTER_API_KEY || '';
  },
  get groqBaseUrl(): string {
    return process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
  },
  get groqApiKey(): string {
    return process.env.GROQ_API_KEY || '';
  },
  models: {
    get visionPrimary(): string {
      return (
        process.env.OPENROUTER_MODEL_VISION ||
        process.env.OPENROUTER_MODEL ||
        'particle-ai/particle-1:free'
      );
    },
    get visionFallback(): string {
      return (
        process.env.OPENROUTER_MODEL_VISION_FALLBACK ||
        'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
      );
    },
    get agentsPrimary(): string {
      return (
        process.env.OPENROUTER_MODEL_AGENTS ||
        process.env.OPENROUTER_MODEL ||
        'particle-ai/particle-1:free'
      );
    },
    get agentsFallback(): string {
      return process.env.OPENROUTER_MODEL_FALLBACK || 'nvidia/nemotron-3.5-super-vl:free';
    },
    get audioSTT(): string {
      return (
        process.env.OPENROUTER_MODEL_AUDIO || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
      );
    },
    get groqAudioPrimary(): string {
      // The full model: turbo is faster but much less accurate on Bangla.
      return process.env.GROQ_MODEL_AUDIO || 'whisper-large-v3';
    },
    get groqAudioFallback(): string {
      return process.env.GROQ_MODEL_AUDIO_FALLBACK || 'whisper-large-v3-turbo';
    },
  },
  headers: {
    referer: 'https://uposhom.health',
    title: 'Uposhom Healthcare Assistant',
  },
};

export type SupportedModelId =
  | 'particle-ai/particle-1:free'
  | 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
  | 'nvidia/nemotron-3.5-super-vl:free'
  | 'whisper-large-v3-turbo'
  | 'whisper-large-v3'
  | (string & {});

export const SUPPORTED_MODELS: readonly string[] = [
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'whisper-large-v3-turbo',
  'whisper-large-v3',
];
