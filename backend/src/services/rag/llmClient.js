import axios from 'axios';
import { config } from '../../config/config.js';
import { ApiError } from '../../utils/apiError.js';
import { ERROR_CODES } from '../../utils/constants.js';

function normalizeBaseUrl(url, fallback) {
  const raw = String(url || fallback || '').trim();
  return raw.replace(/\/+$/, '');
}

function getProviderSettings(overrides = {}) {
  const provider = String(overrides.provider || config.ai.llmProvider || 'openrouter').toLowerCase();
  const model = overrides.model || config.ai.llmModel || 'openrouter/free';
  const timeoutMs = Number(overrides.timeoutMs || config.ai.llmTimeoutMs || 60000);
  const temperature =
    overrides.temperature !== undefined
      ? Number(overrides.temperature)
      : Number(config.ai.llmTemperature ?? 0.2);
  const maxTokens = Number(overrides.maxTokens || config.ai.llmMaxTokens || 1400);

  if (provider === 'mock') {
    return { provider, model: model || 'mock-gitanalyzer', timeoutMs, temperature, maxTokens };
  }

  if (provider === 'openrouter') {
    const apiKey = overrides.apiKey ?? config.ai.openrouterApiKey;
    const baseUrl = normalizeBaseUrl(
      overrides.baseUrl ?? config.ai.openrouterBaseUrl,
      'https://openrouter.ai/api/v1',
    );
    return {
      provider,
      model: model || 'openrouter/free',
      apiKey,
      endpoint: `${baseUrl}/chat/completions`,
      timeoutMs,
      temperature,
      maxTokens,
      extraHeaders: {
        'HTTP-Referer': config.corsOrigin || 'http://localhost:5173',
        'X-Title': 'GitAnalyzer Codebase Assistant',
      },
    };
  }

  if (provider === 'groq') {
    const apiKey = overrides.apiKey ?? config.ai.groqApiKey;
    return {
      provider,
      model: model || 'llama-3.1-8b-instant',
      apiKey,
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      timeoutMs,
      temperature,
      maxTokens,
      extraHeaders: {},
    };
  }

  if (provider === 'ollama') {
    const baseUrl = normalizeBaseUrl(
      overrides.baseUrl ?? config.ai.ollamaBaseUrl,
      'http://127.0.0.1:11434',
    );
    return {
      provider,
      model: model || 'llama3.2',
      apiKey: '',
      endpoint: `${baseUrl}/v1/chat/completions`,
      timeoutMs,
      temperature,
      maxTokens,
      extraHeaders: {},
    };
  }

  throw new ApiError(
    500,
    ERROR_CODES.INTERNAL_ERROR,
    `Unsupported LLM_PROVIDER "${provider}". Expected openrouter, groq, ollama, or mock.`,
  );
}

function buildMockResponse(messages) {
  const userMessage = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const questionMatch = userMessage.match(/Developer Question:\s*([\s\S]*?)(?:\n\nProvide a clear|$)/);
  const question = questionMatch ? questionMatch[1].trim() : 'your question';
  const fileMatches = [...userMessage.matchAll(/<code_chunk\s+file="([^"]+)"[^>]*lines="([^"]+)"/g)].map(
    (m) => `\`${m[1]}\` (lines ${m[2]})`,
  );

  if (fileMatches.length === 0) {
    return "I couldn't find sufficient evidence in the indexed repository files to answer this question accurately.";
  }

  return (
    `Based on the retrieved repository context (${fileMatches.join(', ')}), here is how \`${question}\` works:\n\n` +
    `The relevant implementation is located in ${fileMatches[0]}, which handles the core logic referenced in your query.`
  );
}

function translateLlmError(err, provider) {
  if (err instanceof ApiError) {
    return err;
  }

  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    return new ApiError(
      504,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `LLM provider (${provider}) timed out while generating the answer. Please try again.`,
    );
  }

  const status = err.response?.status;
  const upstreamMsg =
    err.response?.data?.error?.message ||
    err.response?.data?.message ||
    err.message;

  if (status === 429) {
    return new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `LLM provider (${provider}) rate limit reached. Please wait a moment and try again.`,
    );
  }

  if (status === 401 || status === 403) {
    return new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `LLM provider (${provider}) authentication failed. Check your API key configuration.`,
    );
  }

  return new ApiError(
    503,
    ERROR_CODES.EXTERNAL_SERVICE_ERROR,
    `LLM service unavailable (${provider}): ${upstreamMsg}`,
  );
}

/**
 * Generate a full non-streaming chat completion from the configured LLM provider.
 */
export async function generateAnswer({ messages, overrides = {} }) {
  const settings = getProviderSettings(overrides);

  if (settings.provider === 'mock') {
    return {
      content: buildMockResponse(messages),
      model: settings.model,
      provider: settings.provider,
    };
  }

  if ((settings.provider === 'openrouter' || settings.provider === 'groq') && !settings.apiKey) {
    throw new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `Missing API key for LLM_PROVIDER="${settings.provider}". Set ${
        settings.provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GROQ_API_KEY'
      } in your environment.`,
    );
  }

  const headers = {
    'Content-Type': 'application/json',
    ...settings.extraHeaders,
  };
  if (settings.apiKey) {
    headers.Authorization = `Bearer ${settings.apiKey}`;
  }

  try {
    const { data } = await axios.post(
      settings.endpoint,
      {
        model: settings.model,
        messages,
        temperature: settings.temperature,
        max_tokens: settings.maxTokens,
        stream: false,
      },
      { headers, timeout: settings.timeoutMs },
    );

    const choice = data?.choices?.[0];
    const content = (choice?.message?.content ?? choice?.text ?? '').trim();

    if (!content) {
      throw new ApiError(
        503,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        `LLM provider (${settings.provider}) returned an empty response. Please try again.`,
      );
    }

    return {
      content,
      model: data?.model || settings.model,
      provider: settings.provider,
    };
  } catch (err) {
    throw translateLlmError(err, settings.provider);
  }
}

/**
 * Stream chat completion deltas from the configured LLM provider as an async generator.
 */
export async function* streamAnswer({ messages, overrides = {} }) {
  const settings = getProviderSettings(overrides);

  if (settings.provider === 'mock') {
    const full = buildMockResponse(messages);
    const words = full.split(/(\s+)/);
    for (const part of words) {
      if (part) {
        yield { delta: part, model: settings.model, provider: settings.provider };
      }
    }
    return;
  }

  if ((settings.provider === 'openrouter' || settings.provider === 'groq') && !settings.apiKey) {
    throw new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `Missing API key for LLM_PROVIDER="${settings.provider}". Set ${
        settings.provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GROQ_API_KEY'
      } in your environment.`,
    );
  }

  const headers = {
    'Content-Type': 'application/json',
    ...settings.extraHeaders,
  };
  if (settings.apiKey) {
    headers.Authorization = `Bearer ${settings.apiKey}`;
  }

  let response;
  try {
    response = await axios.post(
      settings.endpoint,
      {
        model: settings.model,
        messages,
        temperature: settings.temperature,
        max_tokens: settings.maxTokens,
        stream: true,
      },
      {
        headers,
        timeout: settings.timeoutMs,
        responseType: 'stream',
      },
    );
  } catch (err) {
    throw translateLlmError(err, settings.provider);
  }

  let buffer = '';
  let emittedAny = false;

  try {
    for await (const rawChunk of response.data) {
      buffer += rawChunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') {
          return;
        }
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            emittedAny = true;
            yield {
              delta,
              model: parsed?.model || settings.model,
              provider: settings.provider,
            };
          }
        } catch {
          // Ignore partial SSE keepalive comments or malformed trailing frames
        }
      }
    }
  } catch (err) {
    throw translateLlmError(err, settings.provider);
  }

  if (!emittedAny) {
    const fallback = await generateAnswer({ messages, overrides });
    yield {
      delta: fallback.content,
      model: fallback.model,
      provider: fallback.provider,
    };
  }
}
