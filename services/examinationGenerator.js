'use strict';

const config = require('../config');
const { Examination, ExaminationStation, Specialty } = require('../models');
const { generateJSON } = require('./geminiClient');
const { stationResponseSchema } = require('./stationSchema');
const { buildSystemInstruction, buildStationPrompt, pickVariation } = require('./promptTemplates');
const { validateAndNormaliseStation } = require('./stationValidator');
const aiCache = require('../utils/aiCache');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildCacheKey({ specialtySlug, difficulty, format, durationMinutes, stationCount }) {
  return [
    'stations:v1',
    config.gemini.model,
    specialtySlug,
    difficulty,
    format,
    durationMinutes,
    stationCount,
  ].join('|');
}

/**
 * Generate (or reuse cached) OSCE stations and persist them.
 * Returns { examination, stations, source }.
 */
async function generateExamination({
  specialtyDoc,
  difficulty,
  format,
  stationCount,
  stationDurationMinutes,
  anonymousSessionId,
}) {
  const startedAt = Date.now();
  const cacheKey = buildCacheKey({
    specialtySlug: specialtyDoc.slug,
    difficulty,
    format,
    durationMinutes: stationDurationMinutes,
    stationCount,
  });

  let stationsPayload = aiCache.get(cacheKey);
  let source = 'gemini';
  const totals = { promptTokens: 0, completionTokens: 0 };
  let modelUsed = config.gemini.model;

  if (stationsPayload) {
    source = 'cache';
    console.log(`[Examination] Cache hit for ${cacheKey}`);
  } else {
    stationsPayload = [];
    const avoidTitles = [];

    for (let index = 0; index < stationCount; index += 1) {
      const prompt = buildStationPrompt({
        specialtyName: specialtyDoc.name,
        difficulty,
        format,
        durationMinutes: stationDurationMinutes,
        stationIndex: index + 1,
        stationCount,
        avoidTitles,
        variation: pickVariation(),
      });

      const systemInstruction = buildSystemInstruction({ difficulty, format });

      const { data, meta } = await generateJSON({
        prompt,
        systemInstruction,
        responseSchema: stationResponseSchema,
        temperature: config.gemini.temperature,
        maxOutputTokens: config.gemini.maxOutputTokens,
        label: `station ${index + 1}/${stationCount}`,
      });

      const normalised = validateAndNormaliseStation(data, {
        specialtyName: specialtyDoc.name,
        difficulty,
        format,
        durationMinutes: stationDurationMinutes,
      });

      stationsPayload.push(normalised);
      avoidTitles.push(normalised.title);

      totals.promptTokens += meta.usage.promptTokens;
      totals.completionTokens += meta.usage.completionTokens;
      modelUsed = meta.model;

      console.log(
        `[Examination] Station ${index + 1}/${stationCount} generated: "${normalised.title}" (${normalised.totalMarks} marks)`
      );

      if (index < stationCount - 1) {
        await sleep(config.gemini.requestDelayMs);
      }
    }

    aiCache.set(cacheKey, stationsPayload, config.ai.cacheTtlMs);
  }

  /* ---------------------------------------------------------------- */
  /* Persist: Examination first, then stations, then link + finalise   */
  /* ---------------------------------------------------------------- */

  const examination = await Examination.create({
    anonymousSessionId,
    specialty: specialtyDoc._id,
    specialtyName: specialtyDoc.name,
    difficulty,
    format,
    stationCount,
    stationDurationMinutes,
    status: 'draft',
    generationMeta: {
      model: modelUsed,
      promptTokens: totals.promptTokens,
      completionTokens: totals.completionTokens,
      generatedAt: new Date(),
      generationDurationMs: Date.now() - startedAt,
      source,
    },
  });

  const stationDocs = [];

  try {
    for (let index = 0; index < stationsPayload.length; index += 1) {
      const payload = stationsPayload[index];

      const doc = await ExaminationStation.create({
        examination: examination._id,
        order: index + 1,
        title: payload.title,
        specialty: payload.specialty,
        format: payload.format,
        difficulty: payload.difficulty,
        durationMinutes: payload.durationMinutes,
        scenario: payload.scenario,
        patientDemographics: payload.patientDemographics,
        presentingComplaint: payload.presentingComplaint,
        medicalHistory: payload.medicalHistory,
        vitalSigns: payload.vitalSigns,
        clinicalFindings: payload.clinicalFindings,
        candidateInstructions: payload.candidateInstructions,
        tasks: payload.tasks,
        questions: payload.questions,
        assessmentChecklist: payload.assessmentChecklist,
        totalMarks: payload.totalMarks,
        markingScheme: payload.markingScheme,
        modelAnswers: payload.modelAnswers,
        examinerGuidance: payload.examinerGuidance,
        learningObjectives: payload.learningObjectives,
        generationMeta: { model: modelUsed, generatedAt: new Date() },
      });

      stationDocs.push(doc);
    }

    examination.stations = stationDocs.map((doc) => doc._id);
    examination.status = 'ready';
    examination.generationMeta.generationDurationMs = Date.now() - startedAt;
    await examination.save();
  } catch (error) {
    await Examination.updateOne({ _id: examination._id }, { $set: { status: 'abandoned' } }).catch(() => {});
    throw error;
  }

  // Best-effort specialty statistics update
  Specialty.updateOne(
    { _id: specialtyDoc._id },
    { $inc: { 'examinationStats.totalGeneratedStations': stationDocs.length } }
  ).catch(() => {});

  return { examination, stations: stationDocs, source };
}

module.exports = { generateExamination };
