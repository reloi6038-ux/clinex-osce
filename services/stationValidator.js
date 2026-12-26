'use strict';

const { AppError } = require('../utils/errors');

const CATEGORIES = ['history', 'examination', 'communication', 'investigations', 'management', 'safety', 'professionalism', 'global'];
const GENDERS = ['male', 'female', 'other'];
const PASS_MARK_RATIO = 0.6;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function cleanString(value, fallback = '') {
  return isNonEmptyString(value) ? value.trim() : fallback;
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function fail(message) {
  throw new AppError(`AI-generated station failed validation: ${message}`, 502, 'AI_INVALID_OUTPUT');
}

function normaliseStringArray(value, max) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, max);
}

/**
 * Validate the raw Gemini station object and return a normalised station
 * ready to be persisted as an ExaminationStation document.
 */
function validateAndNormaliseStation(raw, context) {
  if (!raw || typeof raw !== 'object') fail('response is not an object');

  const title = cleanString(raw.title);
  if (!title) fail('missing station title');

  const scenario = cleanString(raw.scenario);
  if (!scenario) fail('missing clinical scenario');

  const candidateInstructions = cleanString(raw.candidateInstructions);
  if (!candidateInstructions) fail('missing candidate instructions');

  const demo = raw.patientDemographics && typeof raw.patientDemographics === 'object' ? raw.patientDemographics : {};
  const genderValue = String(demo.gender || '').toLowerCase();
  const patientDemographics = {
    name: cleanString(demo.name, 'Patient'),
    age: clampInt(demo.age, 0, 120, 40),
    gender: GENDERS.includes(genderValue) ? genderValue : 'other',
    occupation: cleanString(demo.occupation, 'Not stated'),
    ethnicity: cleanString(demo.ethnicity, 'Not stated'),
  };

  const vitals = raw.vitalSigns && typeof raw.vitalSigns === 'object' ? raw.vitalSigns : {};
  const vitalSigns = {
    bloodPressure: cleanString(vitals.bloodPressure, 'Not recorded'),
    heartRate: cleanString(vitals.heartRate, 'Not recorded'),
    respiratoryRate: cleanString(vitals.respiratoryRate, 'Not recorded'),
    temperature: cleanString(vitals.temperature, 'Not recorded'),
    oxygenSaturation: cleanString(vitals.oxygenSaturation, 'Not recorded'),
    bloodGlucose: cleanString(vitals.bloodGlucose, 'Not recorded'),
  };

  const tasks = normaliseStringArray(raw.tasks, 8);
  if (tasks.length === 0) fail('no candidate tasks were generated');

  const questions = normaliseStringArray(raw.questions, 8);

  if (!Array.isArray(raw.assessmentChecklist) || raw.assessmentChecklist.length === 0) {
    fail('no assessment checklist was generated');
  }

  const assessmentChecklist = raw.assessmentChecklist
    .filter((item) => item && typeof item === 'object' && isNonEmptyString(item.criterion))
    .map((item) => ({
      criterion: item.criterion.trim(),
      marks: clampInt(item.marks, 1, 5, 1),
      category: CATEGORIES.includes(String(item.category || '').toLowerCase())
        ? String(item.category).toLowerCase()
        : 'global',
      isCritical: Boolean(item.isCritical),
    }));

  if (assessmentChecklist.length < 5) {
    fail(`checklist has only ${assessmentChecklist.length} items (minimum 5)`);
  }

  const totalMarks = assessmentChecklist.reduce((sum, item) => sum + item.marks, 0);
  if (totalMarks < 10) fail(`total marks (${totalMarks}) are implausibly low`);

  const sectionsByCategory = new Map();
  for (const item of assessmentChecklist) {
    if (!sectionsByCategory.has(item.category)) sectionsByCategory.set(item.category, []);
    sectionsByCategory.get(item.category).push({
      criterion: item.criterion,
      marks: item.marks,
      category: item.category,
      isCritical: item.isCritical,
    });
  }

  const markingScheme = {
    sections: Array.from(sectionsByCategory.entries()).map(([name, items]) => ({ name, items })),
    passMark: Math.ceil(totalMarks * PASS_MARK_RATIO),
  };

  const modelAnswers = Array.isArray(raw.modelAnswers)
    ? raw.modelAnswers
        .filter((entry) => entry && isNonEmptyString(entry.answer))
        .map((entry) => ({
          question: cleanString(entry.question, 'Model answer'),
          answer: entry.answer.trim(),
        }))
        .slice(0, 8)
    : [];

  const learningObjectives = normaliseStringArray(raw.learningObjectives, 8);
  let examinerGuidance = cleanString(raw.examinerGuidance, '');

  if (context.format === 'clinical-procedures' && !/supervis/i.test(examinerGuidance)) {
    examinerGuidance = `${examinerGuidance} This station is for knowledge and rehearsal only. Any clinical procedure must be practised under appropriate clinical supervision.`.trim();
  }

  return {
    title,
    specialty: context.specialtyName,
    format: context.format,
    difficulty: context.difficulty,
    durationMinutes: context.durationMinutes,
    scenario,
    patientDemographics,
    presentingComplaint: cleanString(raw.presentingComplaint, 'Not stated'),
    medicalHistory: cleanString(raw.medicalHistory, 'Not stated'),
    vitalSigns,
    clinicalFindings: cleanString(raw.clinicalFindings, 'Not stated'),
    candidateInstructions,
    tasks,
    questions,
    assessmentChecklist,
    totalMarks,
    markingScheme,
    modelAnswers,
    examinerGuidance,
    learningObjectives,
  };
}

module.exports = { validateAndNormaliseStation, PASS_MARK_RATIO };
