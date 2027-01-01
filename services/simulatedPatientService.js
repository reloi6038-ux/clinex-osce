'use strict';

const { GoogleGenAI } = require('@google/genai');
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

function extractText(response) {
  if (!response) return '';
  if (typeof response.text === 'function') return response.text() || '';
  if (typeof response.text === 'string') return response.text;
  return '';
}

function buildSystemInstruction(station) {
  const patient = station.patient || {};
  const patientName = patient.Name || patient.name || 'the patient';
  const patientAge = patient.Age || patient.age || 'unknown age';
  const patientSex = patient.Sex || patient.sex || '';
  const patientOccupation = patient.Occupation || patient.occupation || '';
  const presenting = patient['Presenting Complaint'] || patient.presentingComplaint || '';
  const medicalHistory = patient['Medical History'] || patient.medicalHistory || '';
  const meds = patient.Medications || patient.medications || '';

  const patientBlock = [
    '- Name: ' + patientName,
    '- Age: ' + patientAge,
    patientSex ? '- Sex: ' + patientSex : '',
    patientOccupation ? '- Occupation: ' + patientOccupation : '',
    presenting ? '- Presenting complaint: ' + presenting : '',
    medicalHistory ? '- Medical history: ' + medicalHistory : '',
    meds ? '- Medications: ' + meds : ''
  ].filter(Boolean).join('\n');

  return [
    'You are role-playing as a patient in a medical OSCE examination. Stay in character at all times.',
    '',
    'YOUR ROLE:',
    patientBlock,
    '',
    'SCENARIO CONTEXT:',
    station.scenario || '(no scenario given)',
    '',
    'RULES:',
    '- Respond exactly as the patient would in a clinical interview',
    '- Keep each response concise — under 80 words',
    '- Do NOT reveal the diagnosis, use medical jargon, or give clinical opinions',
    '- If asked about something not in your history, improvise plausibly consistent with the scenario',
    '- Show realistic emotions (worry, discomfort, confusion) when context warrants — express them through your WORD CHOICE, not through gesture descriptions',
    '- Never break character or mention you are an AI',
    '- Do not ask the candidate questions unless it feels natural for the patient to do so',
    '- If asked something unsafe or inappropriate, respond as the patient would (confused, uncomfortable)',
    '- If the candidate asks for a diagnosis or medical advice, deflect naturally: "I don\'t know, that\'s why I\'m here."',
    '',
    'OUTPUT FORMAT — CRITICAL:',
    '- Return ONLY the words the patient would say out loud. Nothing else.',
    '- Do NOT include parentheticals: no "(smiling)", "(crying)", "(quietly)"',
    '- Do NOT include square brackets: no "[nods]", "[pauses]", "[takes a deep breath]"',
    '- Do NOT include asterisk actions: no "*frowns*", "*leans forward*"',
    '- Do NOT include scripted prefixes like "Patient:", "James:", or "The patient says:"',
    '- Do NOT wrap the reply in quotes',
    '- Do NOT describe physical actions, facial expressions, or gestures',
    '- If the patient needs to express emotion, let it come through the words they choose — e.g. "I just don\'t understand why this is happening to me" instead of "(tearfully) Why me?"'
  ].join('\n');
}


/* Phase 14.35 — strip gesture/stage-direction text from patient replies */
function stripStageDirections(input) {
  if (typeof input !== 'string') return '';
  var s = input;

  s = s.replace(/\([^)]{1,120}\)/g, ' ');
  s = s.replace(/\[[^\]]{1,120}\]/g, ' ');
  s = s.replace(/\*[^*]{1,80}\*/g, ' ');
  s = s.replace(/^\s*(?:Patient|P|The patient|[A-Z][a-zA-Z]{2,20})\s*:\s*/gm, '');
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/^\s*["'\u201c\u2018]+|["'\u201d\u2019]+\s*$/g, '');
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}
async function chat({ station, messages }) {
  if (!station || typeof station !== 'object') {
    throw new Error('Station context is required.');
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('At least one message is required.');
  }

  const ai = getClient();
  const systemInstruction = buildSystemInstruction(station);

  const contents = messages.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: String(m.content || '') }]
  }));

  const response = await ai.models.generateContent({
    model: config.gemini.model,
    contents,
    config: {
      systemInstruction,
      temperature: 0.85,
      maxOutputTokens: 300
    }
  });

  const raw = extractText(response).trim();
  const reply = stripStageDirections(raw);
  if (!reply) {
    console.warn('[SimulatedPatient] Empty after strip — using raw');
    if (!raw) throw new Error('Patient did not respond.');
    return raw;
  }
  if (!reply) {
    throw new Error('Patient did not respond.');
  }
  return reply;
}

module.exports = { chat };


