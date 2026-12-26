'use strict';

const { PatientScenario } = require('../models');
const { AppError } = require('../utils/errors');
const { generateJSON } = require('./geminiClient');
const { patientScenarioSchema } = require('./patientScenarioSchema');

function buildScenarioPrompt({ station }) {
  const demo = station.patientDemographics || {};

  return [
    'You are building a SIMULATED PATIENT character for an OSCE practice platform.',
    '',
    'The candidate (a medical student) will interview this patient. The patient is a real person with a real life — they do NOT know their diagnosis and only describe their experience in lay language.',
    '',
    '## Station data you must turn into a patient character',
    `Specialty: ${station.specialty}`,
    `Format: ${station.format}`,
    `Difficulty: ${station.difficulty}`,
    '',
    `Patient: ${demo.name || 'Patient'}, ${demo.age || 40} years old, ${demo.gender || 'unknown'}, ${demo.occupation || 'occupation not stated'}`,
    '',
    'Scenario the candidate will see:',
    station.scenario || '(not provided)',
    '',
    'Presenting complaint:',
    station.presentingComplaint || '(not provided)',
    '',
    'Medical history the patient knows:',
    station.medicalHistory || '(not provided)',
    '',
    '## Your output',
    'Fill the JSON schema exactly.',
    '',
    'Rules:',
    '- openingLine: 1-2 sentences, natural, first person. What the patient says when the candidate greets them.',
    '- personality: pick the persona that best fits the clinical picture (e.g. anxious for acute chest pain, withdrawn for chronic fatigue).',
    '- symptoms: things the patient feels, described in lay terms. Do NOT use clinical jargon or name the diagnosis.',
    '- medications: "drug name + dose + frequency" where known, or a single entry "none" if they take nothing.',
    '- allergies: known allergies, or a single entry "none known".',
    '- socialHistory: 2-4 facts (living situation, work, smoking/alcohol, diet, exercise).',
    '- redFlags: 2-6 potentially serious symptoms the patient should mention if asked the right question, but will not volunteer.',
    '- hiddenFacts: 3-12 concrete facts the candidate could elicit. For each, write the kind of question that would reveal it (e.g. "asking about chest pain radiation", "asking about past cardiac history").',
    '- consistencyFacts: 2-10 key/value pairs the patient must remain consistent about across the whole conversation (age, occupation, year of diagnosis, number of children, etc.).',
    '- conversationRules.tone: how the patient speaks (e.g. "calm and cooperative", "worried but polite", "irritable and short-tempered").',
    '',
    'CRITICAL: Do NOT include the diagnosis anywhere. Do NOT include examination findings or vital signs — the patient does not see these. Only include what the patient themselves experiences or was told.',
    '',
    'Return only the JSON object matching the response schema.',
  ].join('\n');
}

function validateScenario(data) {
  if (!data || typeof data !== 'object') {
    throw new AppError('Patient scenario: response is not an object.', 502, 'SCENARIO_INVALID');
  }
  if (!data.openingLine || typeof data.openingLine !== 'string' || !data.openingLine.trim()) {
    throw new AppError('Patient scenario: missing openingLine.', 502, 'SCENARIO_INVALID');
  }
  if (!Array.isArray(data.hiddenFacts) || data.hiddenFacts.length < 1) {
    throw new AppError('Patient scenario: missing hiddenFacts.', 502, 'SCENARIO_INVALID');
  }
  if (!Array.isArray(data.symptoms) || data.symptoms.length < 1) {
    throw new AppError('Patient scenario: missing symptoms.', 502, 'SCENARIO_INVALID');
  }
  return data;
}

async function createScenarioDoc(station, data) {
  const demo = station.patientDemographics || {};
  return PatientScenario.create({
    station: station._id,
    persona: {
      name: demo.name || 'Patient',
      age: demo.age || 40,
      gender: demo.gender || 'other',
      occupation: demo.occupation || '',
      background: '',
    },
    personality: data.personality || 'cooperative',
    openingLine: data.openingLine.trim(),
    hiddenFacts: data.hiddenFacts,
    symptoms: data.symptoms || [],
    medicalHistory: data.medicalHistory || [],
    medications: data.medications || [],
    allergies: data.allergies || [],
    socialHistory: data.socialHistory || [],
    redFlags: data.redFlags || [],
    conversationRules: {
      tone: (data.conversationRules && data.conversationRules.tone) || 'natural and realistic',
      maxResponseWords: 80,
      mustStayInCharacter: true,
      avoidGivingDiagnosis: true,
      revealHiddenFactsGradually: true,
    },
    consistencyFacts: data.consistencyFacts || [],
  });
}

async function getOrBuildScenario({ station }) {
  const existing = await PatientScenario.findOne({ station: station._id });
  if (existing) {
    return { scenario: existing, cached: true };
  }

  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const prompt = buildScenarioPrompt({ station });
      const { data } = await generateJSON({
        prompt,
        responseSchema: patientScenarioSchema,
        temperature: 0.8,
        maxOutputTokens: 4096,
        label: `patient scenario for "${station.title}"`,
      });

      validateScenario(data);
      const scenarioDoc = await createScenarioDoc(station, data);

      console.log(
        `[Patient] Scenario built for "${station.title}" (persona: ${scenarioDoc.persona.name}, ${scenarioDoc.hiddenFacts.length} hidden facts)`
      );
      return { scenario: scenarioDoc, cached: false };
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        console.warn(`[Patient] Scenario build attempt 1 failed: ${err.message}. Retrying...`);
      }
    }
  }

  throw lastError || new AppError('Patient scenario build failed.', 502, 'SCENARIO_FAILED');
}

module.exports = { getOrBuildScenario, buildScenarioPrompt, validateScenario };
