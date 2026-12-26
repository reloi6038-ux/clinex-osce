'use strict';

/*
 * The health controller reads mongoose.connection.readyState (either directly
 * or via a helper). Overriding readyState to 1 is enough to make it report
 * "connected" — no need to mock config/database, which varies by project.
 */

const mongoose = require('mongoose');

Object.defineProperty(mongoose.connection, 'readyState', {
  configurable: true,
  get: () => 1
});
Object.defineProperty(mongoose.connection, 'host', {
  configurable: true,
  get: () => 'test-host'
});
Object.defineProperty(mongoose.connection, 'name', {
  configurable: true,
  get: () => 'clinex_osce'
});

const request = require('supertest');
const app = require('../../app');

describe('GET /api/health', () => {
  test('returns 200 with success envelope when DB is connected', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toBeDefined();
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeTruthy();
  });

  test('unknown API endpoint returns 404 JSON', async () => {
    const res = await request(app).get('/api/does-not-exist').expect(404);
    expect(res.body.success).toBe(false);
  });
});
