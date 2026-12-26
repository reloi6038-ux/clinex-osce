'use strict';

let app;

beforeAll(() => {
  process.env.ADMIN_USERNAME = 'testadmin';
  process.env.ADMIN_PASSWORD = 'testpass';
  jest.resetModules();
  app = require('../../app');
});

const request = require('supertest');

function authHeader(user, pass) {
  return 'Basic ' + Buffer.from(user + ':' + pass).toString('base64');
}

describe('Admin routes', () => {
  test('rejects unauthenticated API request', async () => {
    const res = await request(app).get('/api/admin/stats').expect(401);
    expect(res.body.success).toBe(false);
  });

  test('rejects wrong credentials', async () => {
    await request(app)
      .get('/api/admin/stats')
      .set('Authorization', authHeader('testadmin', 'wrong'))
      .expect(401);
  });

  test('accepts valid credentials', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', authHeader('testadmin', 'testpass'))
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.system).toBeTruthy();
  });

  test('rejects unauthenticated HTML admin', async () => {
    await request(app).get('/admin').expect(401);
  });
});
