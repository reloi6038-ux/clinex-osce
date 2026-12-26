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
  'You are a senior clinical examiner grading an OSCE station. ' +
  'Be fair, specific, and constructive. Grade strictly against the task list ' +
  'and what a safe, competent clinician would produce. Avoid empty praise — ' +
  'identify real gaps. Return only the requested JSON, no commentary.';

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    taskResults: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          task: { type: Type.STRING },
          status: { type: Type.STRING },
          score: { type: Type.NUMBER },
          comment: { type: Type.STRING }
        },
        required: ['task', 'status', 'score', 'comment']
      }
    },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    missedPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
    summary: { type: Type.STRING }
  },
  required: ['taskResults', 'strengths', 'missedPoints', 'recommendations', 'summary']
};

function buildPrompt(specialty, station, answer) {
  const tasksText = (station.tasks || [])
    .map((t, i) => `${i + 1}. ${t}`)
    .join('\n');

  const patientText = Object.entries(station.patient || {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

  const vitalsText = Object.entries(station.vitals || {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

  return [
    `SPECIALTY: ${specialty || station.title || 'General'}`,
    `STATION TITLE: ${station.title || 'Untitled station'}`,
    `DIFFICULTY: ${station.difficulty || 'Moderate'}`,
    '',
    'SCENARIO:',
    station.scenario || '(not provided)',
    '',
    'PATIENT:',
    patientText || '(not provided)',
    '',
    'VITAL SIGNS:',
    vitalsText || '(not provided)',
    '',
    'TASKS THE CANDIDATE WAS ASKED TO PERFORM:',
    tasksText,
    '',
    'CANDIDATE WRITTEN ANSWER:',
    '"""',
    answer,
    '"""',
    '',
    'Grade each task on a 0-100 scale:',
    '- 90-100: fully met, excellent detail',
    '- 75-89: met, minor gaps',
    '- 60-74: partially met, notable gaps',
    '- 40-59: significantly incomplete',
    '- 0-39: missed or unsafe',
    '',
    'For each task provide:',
    '- task: the original task text (copy it exactly)',
    '- status: "met" (score 75+), "partial" (40-74), or "missed" (<40)',
    '- score: a number 0-100',
    '- comment: a one-sentence specific comment',
    '',
    'Then provide:',
    '- strengths: 2-3 bullet points on what the candidate did well',
    '- missedPoints: 2-5 critical items the candidate omitted',
    '- recommendations: 2-3 specific, actionable learning recommendations',
    '- summary: 1-2 sentence overall summary',
    '',
    'If the answer is empty or very short, grade each task fairly (most will be "missed") ' +
    'and note the absence of content in missedPoints.'
  ].join('\n');
}

function computeGrade(score) {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Proficient';
  if (score >= 55) return 'Developing';
  if (score >= 40) return 'Needs Improvement';
  return 'Unsatisfactory';
}

function normalizeStatus(status, score) {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'met' || s === 'partial' || s === 'missed') return s;
  if (score >= 75) return 'met';
  if (score >= 40) return 'partial';
  return 'missed';
}

function extractText(response) {
  if (!response) return '';
  if (typeof response.text === 'function') return response.text() || '';
  if (typeof response.text === 'string') return response.text;
  return '';
}

async function assessStation({ specialty, station, answer }) {
  if (!station || typeof station !== 'object') {
    throw new Error('Station data is required.');
  }
  if (!Array.isArray(station.tasks) || station.tasks.length === 0) {
    throw new Error('Station must include a non-empty tasks array.');
  }

  const safeAnswer = typeof answer === 'string' ? answer : '';
  const ai = getClient();
  const prompt = buildPrompt(specialty, station, safeAnswer);

  const response = await ai.models.generateContent({
    model: config.gemini.model,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.4,
      maxOutputTokens: 4096
    }
  });

  const rawText = extractText(response);
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error('Gemini returned invalid JSON.');
  }

  const taskResults = (parsed.taskResults || []).map((t) => {
    const score = Math.max(0, Math.min(100, Number(t.score) || 0));
    return {
      task: String(t.task || ''),
      status: normalizeStatus(t.status, score),
      score: Math.round(score),
      comment: String(t.comment || '')
    };
  });

  const overallScore = taskResults.length
    ? Math.round(
        taskResults.reduce((sum, t) => sum + t.score, 0) / taskResults.length
      )
    : 0;

  return {
    score: overallScore,
    grade: computeGrade(overallScore),
    taskResults,
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
    missedPoints: Array.isArray(parsed.missedPoints) ? parsed.missedPoints.map(String) : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.map(String) : [],
    summary: String(parsed.summary || '')
  };
}

module.exports = { assessStation, computeGrade };
