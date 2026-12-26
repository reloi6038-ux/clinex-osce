'use strict';

const crypto = require('crypto');

const DIFFICULTY_GUIDE = {
  easy: 'final-year medical student or first-year intern: common presentations, classic findings, standard checklists',
  medium: 'graduate doctor or junior trainee: subtler presentations, competing diagnoses, more demanding clinical reasoning',
  hard: 'senior trainee or specialist-level candidate: atypical presentations, comorbidity, nuanced management and patient-safety judgement',
};

const FORMAT_GUIDES = {
  'history-taking': {
    label: 'History-taking',
    aim: 'The candidate takes a focused, structured clinical history from the patient.',
    scenarioGuidance: 'Open with the patient in the consultation setting and how they appear. The patient can answer questions; clinical history details belong in medicalHistory and are revealed only when asked.',
    taskGuidance: 'Take a focused history relevant to the presentation, then summarise the key positives and negatives and offer a differential diagnosis.',
    checklistGuidance: 'Cover the key history points (onset, character, radiation, associated symptoms, red flags, past medical history, drugs and allergies, social and family history) plus communication behaviours (open questions, empathy, signposting, summarising).',
  },
  'physical-examination': {
    label: 'Physical examination',
    aim: 'The candidate performs a focused clinical examination, presents the findings and interprets them.',
    scenarioGuidance: 'Describe the patient and the setting. Put the examination findings in clinicalFindings and the observations in vitalSigns. State which examination the candidate must perform (for example cardiovascular, respiratory, abdominal, neurological or musculoskeletal).',
    taskGuidance: 'Perform the indicated examination, present the findings and give an interpretation.',
    checklistGuidance: 'Assess preparation and consent, systematic technique, key positive and negative findings and interpretation. Include safety and professionalism items such as hand hygiene, exposure and draping, and asking about pain.',
  },
  'clinical-communication': {
    label: 'Clinical communication',
    aim: 'The candidate communicates with the patient in a defined clinical situation (explaining a diagnosis, breaking bad news, obtaining consent, or addressing a complaint).',
    scenarioGuidance: 'Describe the patient, the consultation context and what the candidate has been asked to discuss. Describe the patient personality and likely reactions so the candidate can respond appropriately.',
    taskGuidance: 'Conduct the conversation in the given situation and check the patient understanding before closing.',
    checklistGuidance: 'Assess greeting and introduction, listening and empathy, clear language without jargon, checking understanding, addressing concerns and a safe closing plan.',
  },
  'diagnostic-interpretation': {
    label: 'Diagnostic interpretation',
    aim: 'The candidate interprets clinical data (ECG, chest X-ray report, arterial blood gas, laboratory panel, spirometry or similar) and acts on it.',
    scenarioGuidance: 'Supply the data inside the scenario text (ECG findings and measurements, imaging report, or laboratory values with units) because the candidate cannot open external images. Make the data realistic and internally consistent.',
    taskGuidance: 'Interpret the data, state the key abnormalities, offer a differential diagnosis and the next investigation or action.',
    checklistGuidance: 'Assess identification of the key abnormal findings, correct interpretation, differential diagnosis and immediate management or escalation. Include critical safety items.',
  },
  'emergency-management': {
    label: 'Emergency management',
    aim: 'The candidate recognises a time-critical situation and manages it in priority order (A-E approach, resuscitation, escalation).',
    scenarioGuidance: 'Describe the acutely unwell patient with deranged observations in vitalSigns. The candidate must act within the station time.',
    taskGuidance: 'Assess and manage the patient in priority order, verbalise immediate actions, and state when and to whom to escalate.',
    checklistGuidance: 'Assess A-E assessment, oxygen and monitoring, specific time-critical treatments, requests for senior help, and documentation or handover. Mark life-saving omissions as isCritical=true.',
  },
  'clinical-procedures': {
    label: 'Clinical procedure',
    aim: 'The candidate describes and demonstrates the steps of a clinical procedure with attention to consent, asepsis and safety.',
    scenarioGuidance: 'Describe the patient, the indication and the setting. The station is written for verbal rehearsal: no real patient is present.',
    taskGuidance: 'Explain and rehearse the procedure step by step, including consent, asepsis, equipment, technique, aftercare and complications.',
    checklistGuidance: 'Assess consent, hand hygiene, equipment check, aseptic technique, correct sequence, patient comfort, aftercare and complication recognition. Mark any unsafe step as isCritical=true.',
  },
  'patient-counselling': {
    label: 'Patient counselling',
    aim: 'The candidate explains a condition, treatment or lifestyle change to the patient and agrees a plan.',
    scenarioGuidance: 'Describe the patient, their diagnosis or issue, and what the candidate must explain. Note the patient preferences, health literacy and concerns.',
    taskGuidance: 'Counsel the patient, explore their understanding and concerns, agree a plan and arrange follow-up.',
    checklistGuidance: 'Assess explanation in plain language, exploring concerns, shared decision-making, safety-netting advice and follow-up. Include adherence and side-effect counselling.',
  },
  'clinical-reasoning': {
    label: 'Clinical reasoning',
    aim: 'The candidate works through a diagnostic and management problem, usually from a case vignette without a live patient.',
    scenarioGuidance: 'Present a case vignette with history, examination findings, vital signs and initial investigations. Include distractors and at least one important negative.',
    taskGuidance: 'Summarise the problem, give a differential diagnosis with justification, choose investigations and outline initial management.',
    checklistGuidance: 'Assess problem summary, justified differential, appropriate investigations and safe initial management. Reward prioritisation and acknowledgement of uncertainty.',
  },
  'prescription-writing': {
    label: 'Prescription writing',
    aim: 'The candidate writes a safe, complete prescription and explains it.',
    scenarioGuidance: 'Describe the patient with age, weight where relevant, renal and hepatic function, allergies, current drugs and the diagnosis or indication. Specify the drug class, or let the candidate choose within a named class.',
    taskGuidance: 'Write the prescription (drug, dose, route, frequency, duration), check for allergies and interactions, and explain the key points to the patient.',
    checklistGuidance: 'Assess correct drug choice, dose, route, frequency, duration, allergy and interaction checks, renal adjustment where relevant, and patient explanation. Mark allergy or dose errors as isCritical=true.',
  },
  'medication-safety': {
    label: 'Medication safety',
    aim: 'The candidate reviews medication and identifies interactions, contraindications or administration errors.',
    scenarioGuidance: 'List the patient medications with doses and the clinical problem. Include at least one significant interaction or safety issue.',
    taskGuidance: 'Review the medication, identify the safety issues, propose changes and explain them to the patient.',
    checklistGuidance: 'Assess identification of each key interaction or contraindication, the proposed change, monitoring, and communication with the patient or team. Mark missed critical interactions as isCritical=true.',
  },
};

const SYSTEM_RULES = [
  'You are a consultant clinician and a senior OSCE examiner who writes stations for a medical examination.',
  'ClinEx OSCE is an open-source practice platform: stations are for education, not real patient care.',
  '',
  'Non-negotiable rules:',
  '1. Produce original, medically accurate, internally consistent content. Never copy an existing published station.',
  '2. Never state the diagnosis in the candidate instructions — the candidate must reach it. The scenario may describe findings and history neutrally.',
  '3. The scenario is what the candidate sees on entering the station: how the patient looks, the setting, and any findings or data supplied in the station. Put information the candidate must elicit by questioning in medicalHistory and the patient description.',
  '4. Checklist items must be observable behaviours or specific content points, phrased as criteria an examiner can tick. Mark critical safety items with isCritical=true.',
  '5. Marks are integers from 1 to 5. Use 6 to 18 checklist items with a total between 20 and 40 marks.',
  '6. Use plausible observations with units, consistent with the presentation.',
  '7. Do not use real patient names, real institutions, brand names or real clinicians. Invent ordinary names.',
  '8. Do not include any text outside the JSON object.',
  '9. If the station format is clinical-procedures, candidateInstructions must say the procedure is for knowledge and rehearsal only and requires supervised clinical practice, and examinerGuidance must repeat that caution.',
  '10. Use SI units and internationally understood terminology. Avoid region-specific drug brand names.',
].join('\n');

const VARIATION_SETS = {
  ageBands: ['18-29 years', '30-44 years', '45-59 years', '60-74 years', '75 years or older'],
  settings: ['Emergency department', 'General practice surgery', 'Outpatient clinic', 'Inpatient ward', 'Community or home visit'],
  presentations: ['an acute problem', 'a subacute problem lasting 2-6 weeks', 'a chronic problem with a recent change'],
};

function pickVariation() {
  const pick = (items) => items[crypto.randomInt(items.length)];
  return `patient aged ${pick(VARIATION_SETS.ageBands)}, ${pick(VARIATION_SETS.settings)}, presenting with ${pick(VARIATION_SETS.presentations)}`;
}

function buildSystemInstruction({ difficulty, format }) {
  const guide = FORMAT_GUIDES[format];
  return [
    SYSTEM_RULES,
    '',
    `Difficulty: ${difficulty} — ${DIFFICULTY_GUIDE[difficulty]}.`,
    `Station format: ${guide.label} — ${guide.aim}`,
  ].join('\n');
}

function buildStationPrompt({
  specialtyName,
  difficulty,
  format,
  durationMinutes,
  stationIndex,
  stationCount,
  avoidTitles = [],
  variation,
}) {
  const guide = FORMAT_GUIDES[format];
  const avoid = avoidTitles.length
    ? avoidTitles.map((title, index) => `${index + 1}. ${title}`).join('\n')
    : 'None yet.';

  return [
    `Design OSCE station ${stationIndex} of ${stationCount} for ClinEx OSCE.`,
    '',
    `Specialty: ${specialtyName}`,
    `Difficulty: ${difficulty} — ${DIFFICULTY_GUIDE[difficulty]}`,
    `Station format: ${guide.label}`,
    `Station duration: ${durationMinutes} minutes`,
    `Variation cue (use it to keep this station fresh): ${variation}`,
    '',
    'Format-specific requirements:',
    `- Aim: ${guide.aim}`,
    `- Scenario: ${guide.scenarioGuidance}`,
    `- Candidate tasks: ${guide.taskGuidance}`,
    `- Checklist: ${guide.checklistGuidance}`,
    '',
    'Titles already used in this examination (must not be duplicated or paraphrased):',
    avoid,
    '',
    'Return only the JSON object matching the response schema. Every field must be filled with station-specific content — no placeholders and no "N/A".',
  ].join('\n');
}

module.exports = {
  DIFFICULTY_GUIDE,
  FORMAT_GUIDES,
  SYSTEM_RULES,
  pickVariation,
  buildSystemInstruction,
  buildStationPrompt,
};
