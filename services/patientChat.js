'use strict';

const config = require('../config');
const { generateChat } = require('./geminiClient');
const { buildSystemInstruction } = require('./patientPrompt');

/**
 * Send the conversation to Gemini and get a patient reply.
 * messages = array of { role: 'candidate' | 'patient' | 'system', content: string }
 * The last non-system message must be from the candidate.
 */
async function replyAsPatient(scenario, messages) {
  const conversation = messages
    .filter((m) => m.role === 'candidate' || m.role === 'patient')
    .map((m) => ({
      role: m.role === 'candidate' ? 'user' : 'model',
      text: m.content,
    }));

  if (conversation.length === 0) {
    throw new Error('No messages to send to Gemini.');
  }

  const systemInstruction = buildSystemInstruction(scenario);

  const { text, meta } = await generateChat({
    messages: conversation,
    systemInstruction,
    temperature: config.patient.temperature,
    maxOutputTokens: config.patient.maxOutputTokens,
    label: `patient reply (${scenario.persona && scenario.persona.name ? scenario.persona.name : 'unknown'})`,
  });

  return { text, meta };
}

module.exports = { replyAsPatient };
