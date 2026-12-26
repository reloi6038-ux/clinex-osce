'use strict';

const config = require('../config');
const { AppError } = require('../utils/errors');

let aiClient = null;

function isConfigured() {
  return Boolean(config.gemini.apiKey);
}

function getClient() {
  if (!isConfigured()) {
    throw new AppError(
      'AI service is not configured. Set GEMINI_API_KEY in the server environment.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }

  if (!aiClient) {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require('@google/genai'));
    } catch (err) {
      throw new AppError(
        'Gemini SDK is not installed. Run: npm install @google/genai',
        503,
        'AI_SDK_MISSING'
      );
    }
    aiClient = new GoogleGenAI({ apiKey: config.gemini.apiKey });
  }

  return aiClient;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new AppError(`${label} timed out after ${ms} ms.`, 504, 'AI_TIMEOUT'));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function normaliseStatus(err) {
  const candidates = [err && err.status, err && err.statusCode, err && err.response && err.response.status, err && err.code];
  for (const candidate of candidates) {
    const n = Number(candidate);
    if (!Number.isNaN(n) && n >= 400 && n < 600) return n;
  }

  const text = `${(err && err.status) || ''} ${(err && err.code) || ''} ${(err && err.message) || ''}`;
  if (/RESOURCE_EXHAUSTED|\b429\b/.test(text)) return 429;
  if (/UNAVAILABLE|\b503\b/.test(text)) return 503;
  if (/DEADLINE_EXCEEDED|timeout/i.test(text)) return 504;
  if (/INVALID_ARGUMENT|\b400\b/.test(text)) return 400;
  if (/PERMISSION_DENIED|API_KEY_INVALID|API key|\b403\b/.test(text)) return 403;
  if (/NOT_FOUND|\b404\b/.test(text)) return 404;
  return 502;
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 503 || status === 504;
}

function parseRetryDelaySeconds(err) {
  const details =
    (err && (err.details || err.errorDetails || (err.response && err.response.data && err.response.data.error && err.response.data.error.details))) || [];

  if (Array.isArray(details)) {
    for (const detail of details) {
      if (detail && typeof detail.retryDelay === 'string') {
        const match = /^(\d+(?:\.\d+)?)s$/.exec(detail.retryDelay.trim());
        if (match) return Math.ceil(parseFloat(match[1]));
      }
    }
  }

  const headers = (err && ((err.response && err.response.headers) || err.headers)) || {};
  const retryAfter = headers['retry-after'] || headers['Retry-After'];
  if (retryAfter) {
    const n = Number(retryAfter);
    if (!Number.isNaN(n) && n > 0) return Math.ceil(n);
  }

  return null;
}

function computeBackoffMs(attempt, retryAfterSeconds) {
  if (retryAfterSeconds) return Math.min(retryAfterSeconds * 1000, 60000);
  const base = 1500 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 500);
  return Math.min(base + jitter, 30000);
}

function mapError(error, modelName) {
  if (error instanceof AppError) return error;

  const status = normaliseStatus(error);
  const retryAfterSeconds = parseRetryDelaySeconds(error);
  const upstreamMessage = String((error && error.message) || 'Unknown Gemini error');

  if (status === 429) {
    return new AppError(
      'The AI service rate limit or free-tier daily quota has been reached. Please wait and try again later.',
      429,
      'AI_RATE_LIMITED',
      { model: modelName, upstreamMessage },
      retryAfterSeconds || 60
    );
  }
  if (status === 503) {
    return new AppError(
      'The AI service is temporarily unavailable (Google-side capacity). Please try again shortly.',
      503,
      'AI_UNAVAILABLE',
      { model: modelName, upstreamMessage }
    );
  }
  if (status === 504) {
    return new AppError('The AI request timed out. Please try again.', 504, 'AI_TIMEOUT', { model: modelName });
  }
  if (status === 400) {
    return new AppError(
      'The AI request was rejected as invalid. Check GEMINI_MODEL and the response schema.',
      502,
      'AI_BAD_REQUEST',
      { model: modelName, upstreamMessage }
    );
  }
  if (status === 403) {
    return new AppError('The AI service rejected the API key. Check GEMINI_API_KEY.', 502, 'AI_AUTH_FAILED', { model: modelName });
  }
  if (status === 404) {
    return new AppError(
      `The configured Gemini model "${modelName}" is not available for this API key. Update GEMINI_MODEL to a model listed in AI Studio.`,
      502,
      'AI_MODEL_NOT_FOUND',
      { model: modelName }
    );
  }
  return new AppError('The AI service returned an unexpected error.', 502, 'AI_ERROR', { model: modelName, upstreamMessage });
}

function extractText(response) {
  if (!response) return '';
  const text = response.text;
  if (typeof text === 'string') return text;
  if (typeof text === 'function') {
    try {
      return text.call(response) || '';
    } catch (err) {
      return '';
    }
  }
  return '';
}

function extractUsage(response) {
  const usage = (response && response.usageMetadata) || {};
  return {
    promptTokens: Number(usage.promptTokenCount) || 0,
    completionTokens: Number(usage.candidatesTokenCount) || 0,
    totalTokens: Number(usage.totalTokenCount) || 0,
  };
}

function parseJsonLoose(text) {
  const cleaned = String(text)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Model fallback chain                                                */
/* ------------------------------------------------------------------ */

/**
 * Candidate model list: the requested/primary model first, then configured fallbacks.
 * Deduplicated and empty-safe.
 */
function candidateModels(requestedModel) {
  const primary = requestedModel || config.gemini.model;
  const list = [primary, ...(config.gemini.fallbackModels || [])];
  const seen = new Set();
  return list.filter((m) => {
    if (!m || seen.has(m)) return false;
    seen.add(m);
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* Core call with retries + model fallback                             */
/* ------------------------------------------------------------------ */

async function runGenerate({ model, contents, genConfig, label }) {
  const ai = getClient();
  const models = candidateModels(model);
  const maxAttempts = config.gemini.maxRetries + 1;

  let lastError = null;
  let lastModel = models[0];
  const modelsTried = [];

  for (let mi = 0; mi < models.length; mi += 1) {
    const modelName = models[mi];
    lastModel = modelName;
    modelsTried.push(modelName);

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({ model: modelName, contents, config: genConfig }),
          config.gemini.timeoutMs,
          `Gemini (${modelName})`
        );

        if (mi > 0) {
          console.log(`[Gemini] ${label} succeeded on fallback model ${modelName}`);
        }
        return { response, modelName };
      } catch (error) {
        lastError = error;
        const status = normaliseStatus(error);

        // 400 / 403 etc. — our request or key; retrying or falling back will not help
        if (status !== 404 && !isRetryableStatus(status)) {
          throw mapError(error, modelName);
        }

        // Retired / unavailable model — skip retries on this model
        if (status === 404) {
          console.warn(
            `[Gemini] ${label} model ${modelName} returned 404 (not available for this key).`
          );
          break;
        }

        // Retryable provider status (429 / 500 / 503 / 504)
        if (attempt < maxAttempts - 1) {
          const delayMs = computeBackoffMs(attempt, parseRetryDelaySeconds(error));
          console.warn(
            `[Gemini] ${label} attempt ${attempt + 1}/${maxAttempts} on ${modelName} failed (HTTP ${status}). Retrying in ${Math.round(delayMs / 1000)}s...`
          );
          await sleep(delayMs);
          continue;
        }

        console.warn(
          `[Gemini] ${label} model ${modelName} still failing after ${maxAttempts} attempts (HTTP ${status}).`
        );
        break;
      }
    }

    if (mi < models.length - 1) {
      console.warn(`[Gemini] ${label} falling back to ${models[mi + 1]}...`);
    }
  }

  const error = mapError(lastError, lastModel);
  error.details = { ...(error.details || {}), modelsTried };
  throw error;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

async function generateJSON({
  prompt,
  systemInstruction = undefined,
  responseSchema,
  temperature,
  maxOutputTokens,
  model,
  label = 'generateJSON',
}) {
  const genConfig = {
    responseMimeType: 'application/json',
    responseSchema,
    temperature: temperature === undefined ? config.gemini.temperature : temperature,
    maxOutputTokens: maxOutputTokens || config.gemini.maxOutputTokens,
  };

  if (systemInstruction) genConfig.systemInstruction = systemInstruction;

  const { response, modelName } = await runGenerate({ model, contents: prompt, genConfig, label });

  const text = extractText(response);
  if (!text.trim()) {
    throw new AppError('The AI service returned an empty response.', 502, 'AI_EMPTY_RESPONSE', { model: modelName });
  }

  let data;
  try {
    data = parseJsonLoose(text);
  } catch (err) {
    throw new AppError('The AI response was not valid JSON.', 502, 'AI_INVALID_JSON', {
      model: modelName,
      upstreamMessage: err.message,
    });
  }

  return {
    data,
    meta: { model: modelName, usage: extractUsage(response), rawText: text },
  };
}

async function generateText({
  prompt,
  systemInstruction = undefined,
  temperature,
  maxOutputTokens,
  model,
  label = 'generateText',
}) {
  const genConfig = {
    temperature: temperature === undefined ? config.gemini.temperature : temperature,
    maxOutputTokens: maxOutputTokens || config.gemini.maxOutputTokens,
  };

  if (systemInstruction) genConfig.systemInstruction = systemInstruction;

  const { response, modelName } = await runGenerate({ model, contents: prompt, genConfig, label });

  const text = extractText(response);
  if (!text.trim()) {
    throw new AppError('The AI service returned an empty response.', 502, 'AI_EMPTY_RESPONSE', { model: modelName });
  }

  return {
    text: text.trim(),
    meta: { model: modelName, usage: extractUsage(response) },
  };
}

async function generateChat({
  messages,
  systemInstruction = undefined,
  temperature,
  maxOutputTokens,
  model,
  label = 'generateChat',
}) {
  const contents = messages.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }],
  }));

  const genConfig = {
    temperature: temperature === undefined ? config.gemini.temperature : temperature,
    maxOutputTokens: maxOutputTokens || config.gemini.maxOutputTokens,
  };

  if (systemInstruction) genConfig.systemInstruction = systemInstruction;

  const { response, modelName } = await runGenerate({ model, contents, genConfig, label });

  const text = extractText(response);
  if (!text.trim()) {
    throw new AppError('The AI service returned an empty response.', 502, 'AI_EMPTY_RESPONSE', { model: modelName });
  }

  return {
    text: text.trim(),
    meta: { model: modelName, usage: extractUsage(response) },
  };
}

module.exports = { generateJSON, generateText, generateChat, isConfigured };
