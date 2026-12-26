'use strict';


const config = require('../config');
const { generateJSON, isConfigured } = require('../services/geminiClient');
const { stationResponseSchema } = require('../services/stationSchema');
const { buildSystemInstruction, buildStationPrompt, pickVariation } = require('../services/promptTemplates');
const { validateAndNormaliseStation } = require('../services/stationValidator');

const mode = process.argv[2] || 'ping';

async function ping() {
  const schema = {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      reply: { type: 'string' },
    },
    required: ['ok', 'reply'],
    additionalProperties: false,
  };

  const started = Date.now();
  const { data, meta } = await generateJSON({
    prompt: 'Reply with ok=true and a short one-sentence greeting for a medical OSCE practice platform.',
    responseSchema: schema,
    temperature: 0.2,
    maxOutputTokens: 300,
    label: 'ping',
  });

  console.log('Ping OK');
  console.log('  Model   :', meta.model);
  console.log('  Usage   :', JSON.stringify(meta.usage));
  console.log('  Latency :', Date.now() - started, 'ms');
  console.log('  Reply   :', JSON.stringify(data));
}

async function station() {
  const started = Date.now();
  const context = {
    specialtyName: 'General Medicine',
    difficulty: 'medium',
    format: 'history-taking',
    durationMinutes: 10,
  };

  const prompt = buildStationPrompt({
    ...context,
    stationIndex: 1,
    stationCount: 1,
    avoidTitles: [],
    variation: pickVariation(),
  });

  const systemInstruction = buildSystemInstruction({ difficulty: context.difficulty, format: context.format });

  const { data, meta } = await generateJSON({
    prompt,
    systemInstruction,
    responseSchema: stationResponseSchema,
    label: 'station-test',
  });

  const normalised = validateAndNormaliseStation(data, context);

  console.log('Station generation OK');
  console.log('  Model          :', meta.model);
  console.log('  Usage          :', JSON.stringify(meta.usage));
  console.log('  Latency        :', Date.now() - started, 'ms');
  console.log('  Title          :', normalised.title);
  console.log('  Patient        :', normalised.patientDemographics.name + ', ' + normalised.patientDemographics.age + ', ' + normalised.patientDemographics.gender);
  console.log('  Checklist items:', normalised.assessmentChecklist.length);
  console.log('  Total marks    :', normalised.totalMarks, '(pass mark ' + normalised.markingScheme.passMark + ')');
  console.log('  Critical items :', normalised.assessmentChecklist.filter((item) => item.isCritical).length);
  console.log('  Tasks          :', normalised.tasks.length, '| Questions:', normalised.questions.length);
}

(async () => {
  if (!isConfigured()) {
    console.error('GEMINI_API_KEY is missing from .env. Add your key and retry.');
    process.exit(1);
  }

  console.log('Model:', config.gemini.model);
  console.log('Mode :', mode);
  console.log('');

  if (mode === 'station') {
    await station();
  } else {
    await ping();
  }
})().catch((err) => {
  console.error('FAILED:', err.message);
  if (err.code) console.error('  Code   :', err.code);
  if (err.statusCode) console.error('  Status :', err.statusCode);
  if (err.retryAfterSeconds) console.error('  Retry after:', err.retryAfterSeconds, 'seconds');
  if (err.details) console.error('  Details:', JSON.stringify(err.details, null, 2));
  process.exit(1);
});

