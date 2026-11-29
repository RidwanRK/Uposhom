import OpenAI from 'openai';
import { OpenAIProvider, OpenAIChatCompletionsModel } from '@openai/agents';
import { AI_CONFIG, type SupportedModelId } from './config.js';

/**
 * Creates an OpenAI SDK client configured for OpenRouter.
 */
export function createOpenRouterClient(apiKey?: string, baseURL?: string): OpenAI {
  const key = apiKey || process.env.OPENROUTER_API_KEY || 'mock-key-for-local-development';
  const url = baseURL || process.env.OPENROUTER_BASE_URL || AI_CONFIG.openRouterBaseUrl;

  return new OpenAI({
    apiKey: key,
    baseURL: url,
    defaultHeaders: {
      'HTTP-Referer': AI_CONFIG.headers.referer,
      'X-Title': AI_CONFIG.headers.title,
    },
  });
}

/**
 * Creates an OpenAI SDK client configured for Groq's OpenAI-compatible audio/chat endpoint.
 */
export function createGroqClient(apiKey?: string, baseURL?: string): OpenAI {
  const key = apiKey || process.env.GROQ_API_KEY || AI_CONFIG.groqApiKey || 'mock-groq-key';
  const url = baseURL || process.env.GROQ_BASE_URL || AI_CONFIG.groqBaseUrl;

  return new OpenAI({
    apiKey: key,
    baseURL: url,
  });
}

/**
 * Creates an OpenAIProvider instance configured with the OpenRouter client.
 */
export function createOpenRouterProvider(openaiClient?: OpenAI): OpenAIProvider {
  const client = openaiClient || createOpenRouterClient();
  return new OpenAIProvider({ openAIClient: client });
}

/**
 * Creates an OpenAIChatCompletionsModel for OpenAI Agents SDK running over OpenRouter.
 * If modelId is not provided, defaults to the configured agentsPrimary model slug.
 */
export function createOpenRouterAgentModel(
  modelId?: SupportedModelId,
  openaiClient?: OpenAI,
): OpenAIChatCompletionsModel & { model: string } {
  const chosenModel = modelId || AI_CONFIG.models.agentsPrimary;
  const client = openaiClient || createOpenRouterClient();
  const instance = new OpenAIChatCompletionsModel(client, chosenModel);
  Object.defineProperty(instance, 'model', {
    value: chosenModel,
    writable: false,
    enumerable: true,
  });
  return instance as OpenAIChatCompletionsModel & { model: string };
}
