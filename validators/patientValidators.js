'use strict';

const config = require('../config');

function validateMessageBody(body = {}) {
  const errors = [];
  const value = {};

  if (body.message === undefined || typeof body.message !== 'string') {
    errors.push('message is required and must be a string.');
  } else if (body.message.trim().length === 0) {
    errors.push('message cannot be empty.');
  } else if (body.message.length > config.patient.maxMessageLength) {
    errors.push(`message exceeds the ${config.patient.maxMessageLength} character limit.`);
  } else {
    value.message = body.message.trim();
  }

  return { errors, value };
}

function validateStartBody(body = {}) {
  const errors = [];
  const value = {};

  if (!body.stationId && !body.scenarioId) {
    errors.push('Provide either stationId or scenarioId.');
  }

  if (body.stationId && typeof body.stationId !== 'string') {
    errors.push('stationId must be a string.');
  } else if (body.stationId) {
    value.stationId = body.stationId;
  }

  if (body.scenarioId && typeof body.scenarioId !== 'string') {
    errors.push('scenarioId must be a string.');
  } else if (body.scenarioId) {
    value.scenarioId = body.scenarioId;
  }

  return { errors, value };
}

module.exports = { validateMessageBody, validateStartBody };
