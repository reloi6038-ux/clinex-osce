'use strict';

const { GoogleGenAI, Type } = require('@google/genai');
const config = require('../config');

let client = null;

function getClient() {
  if (!config.gemini.apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Add it to .env.');
  }
  if (!client) {
    client = new GoogleGenAI({ apiKey: config.gemini.apiKey });
  }
  return client;
}

const SYSTEM_INSTRUCTION =
  'You are a senior clinical examiner designing Objective Structured Clinical ' +
  'Examination (OSCE) stations for healthcare professionals. Every station must ' +
  'be clinically realistic, safe, and aligned with current best practice. ' +
  'Return only the requested JSON structure, no commentary.';

function buildPrompt(specialty, count, difficulty) {
  return [
    `Generate ${count} original OSCE station${count === 1 ? '' : 's'} for the specialty: "${specialty}".`,
    `Difficulty: ${difficulty}.`,
    '',
    'Each station must include:',
    '1. A concise title (max 10 words).',
    '2. A clinical scenario of 2-4 sentences written for the candidate.',
    '3. Patient demographics (name, age, sex, occupation, presenting complaint, medical history if relevant).',
    '4. A complete set of vital signs.',
    '5. A task list of 4-6 concrete actions the candidate must perform.',
    '',
    'Make every station distinct. Avoid duplicating scenarios within the same set.',
    'Use realistic but fictional patient names.',
    'The scenario should not reveal the diagnosis outright - the candidate must work for it.'
  ].join('\n');
}

const RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      difficulty: { type: Type.STRING },
      scenario: { type: Type.STRING },
      patient: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          age: { type: Type.STRING },
          sex: { type: Type.STRING },
          occupation: { type: Type.STRING },
          presentingComplaint: { type: Type.STRING },
          medicalHistory: { type: Type.STRING, nullable: true }
        },
        required: ['name', 'age', 'sex', 'occupation', 'presentingComplaint']
      },
      vitals: {
        type: Type.OBJECT,
        properties: {
          bloodPressure: { type: Type.STRING },
          heartRate: { type: Type.STRING },
          respiratoryRate: { type: Type.STRING },
          oxygenSaturation: { type: Type.STRING },
          temperature: { type: Type.STRING },
          other: { type: Type.STRING, nullable: true }
        },
        required: ['bloodPressure', 'heartRate', 'respiratoryRate', 'oxygenSaturation', 'temperature']
      },
      tasks: {
        type: Type.ARRAY,
        items: { type: Type.STRING }
      }
    },
    required: ['title', 'difficulty', 'scenario', 'patient', 'vitals', 'tasks']
  }
};

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Gemini request timed out after ${ms}ms`)),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function withRetry(fn, maxRetries, baseDelayMs) {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt > maxRetries) break;
      const delay = baseDelayMs * attempt;
      console.warn(`[Gemini] Attempt ${attempt} failed (${err.message}). Retrying in ${delay}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

function extractText(response) {
  if (!response) return '';
  if (typeof response.text === 'function') return response.text() || '';
  if (typeof response.text === 'string') return response.text;
  return '';
}

function transformStation(station, specialty, index) {
  const slug = specialty.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const patient = {
    Name: station.patient.name,
    Age: station.patient.age,
    Sex: station.patient.sex,
    Occupation: station.patient.occupation,
    'Presenting Complaint': station.patient.presentingComplaint
  };
  if (station.patient.medicalHistory) {
    patient['Medical History'] = station.patient.medicalHistory;
  }

  const vitals = {
    'Blood Pressure': station.vitals.bloodPressure,
    'Heart Rate': station.vitals.heartRate,
    'Respiratory Rate': station.vitals.respiratoryRate,
    'Oxygen Saturation': station.vitals.oxygenSaturation,
    Temperature: station.vitals.temperature
  };
  if (station.vitals.other) {
    vitals.Other = station.vitals.other;
  }

  const diff = ['Easy', 'Moderate', 'Difficult'].includes(station.difficulty)
    ? station.difficulty
    : 'Moderate';

  return {
    id: `ai-${slug}-${index}-${Date.now().toString(36)}`,
    title: station.title,
    difficulty: diff,
    scenario: station.scenario,
    patient,
    vitals,
    tasks: Array.isArray(station.tasks) ? station.tasks : []
  };
}

async function generateStations({ specialty, count = 3, difficulty = 'Moderate' }) {
  if (!specialty || typeof specialty !== 'string') {
    throw new Error('A specialty is required.');
  }

  const safeCount = Math.max(1, Math.min(10, parseInt(count, 10) || 3));
  const safeDifficulty = ['Easy', 'Moderate', 'Difficult'].includes(difficulty)
    ? difficulty
    : 'Moderate';

  const ai = getClient();
  const prompt = buildPrompt(specialty, safeCount, safeDifficulty);

  const response = await withTimeout(
    withRetry(
      () => ai.models.generateContent({
        model: config.gemini.model,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.9,
          maxOutputTokens: 4096
        }
      }),
      config.gemini.maxRetries,
      config.gemini.retryDelayMs || 1500
    ),
    config.gemini.timeoutMs
  );

  const rawText = extractText(response);
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Gemini returned invalid JSON: ${rawText.slice(0, 120)}`);
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Gemini returned no stations.');
  }

  return parsed.slice(0, safeCount).map((station, i) =>
    transformStation(station, specialty, i)
  );
}

module.exports = { generateStations };
