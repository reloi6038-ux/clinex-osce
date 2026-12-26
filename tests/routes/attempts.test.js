'use strict';

jest.mock('../../models/Attempt', () => ({
  create: jest.fn(),
  findOne: jest.fn(),
  find: jest.fn()
}));

const request = require('supertest');
const Attempt = require('../../models/Attempt');
const app = require('../../app');

function makeDoc(overrides = {}) {
  return {
    attemptId: 'att-test-1',
    status: 'running',
    stations: [{ uid: 'stn-1', answer: '' }],
    totalActiveMs: 0,
    save: jest.fn().mockResolvedValue(),
    ...overrides
  };
}

describe('Attempt routes', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('POST /api/attempts', () => {
    const validPayload = {
      sessionId: 'ses-1',
      specialty: 'Cardiology',
      difficulty: 'Moderate',
      durationMs: 600000,
      generatedBy: 'ai',
      stations: [{ _uid: 'stn-1', title: 'Station', difficulty: 'Moderate', scenario: 's', patient: {}, vitals: {}, tasks: ['t'] }]
    };

    test('creates attempt', async () => {
      Attempt.create.mockResolvedValue({ attemptId: 'att-test-1', startedAt: new Date() });
      const res = await request(app).post('/api/attempts').send(validPayload).expect(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.attemptId).toBe('att-test-1');

      const arg = Attempt.create.mock.calls[0][0];
      expect(arg.attemptId).toMatch(/^att-/);
      expect(arg.status).toBe('running');
      expect(arg.stations[0].uid).toBe('stn-1');
      expect(arg.stations[0].answer).toBe('');
    });

    test('normalizes unknown difficulty to Moderate', async () => {
      Attempt.create.mockResolvedValue({ attemptId: 'att-test-2', startedAt: new Date() });
      await request(app).post('/api/attempts').send({ ...validPayload, difficulty: 'Weird' }).expect(201);
      expect(Attempt.create.mock.calls[0][0].difficulty).toBe('Moderate');
    });

    test('rejects missing sessionId', async () => {
      const { sessionId, ...rest } = validPayload;
      await request(app).post('/api/attempts').send(rest).expect(400);
    });

    test('rejects missing stations', async () => {
      await request(app).post('/api/attempts').send({ ...validPayload, stations: [] }).expect(400);
    });

    test('rejects invalid durationMs', async () => {
      await request(app).post('/api/attempts').send({ ...validPayload, durationMs: 0 }).expect(400);
    });
  });

  describe('GET /api/attempts/:id', () => {
    test('returns attempt', async () => {
      Attempt.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ attemptId: 'att-1', status: 'running' })
      });
      const res = await request(app).get('/api/attempts/att-1').expect(200);
      expect(res.body.data.attemptId).toBe('att-1');
    });

    test('returns 404 when not found', async () => {
      Attempt.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
      await request(app).get('/api/attempts/att-missing').expect(404);
    });
  });

  describe('PUT /api/attempts/:id', () => {
    test('updates answers and totalActiveMs', async () => {
      const doc = makeDoc();
      Attempt.findOne.mockResolvedValue(doc);

      const res = await request(app)
        .put('/api/attempts/att-test-1')
        .send({ answers: { 'stn-1': 'hello' }, totalActiveMs: 5000 })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(doc.stations[0].answer).toBe('hello');
      expect(doc.totalActiveMs).toBe(5000);
      expect(doc.save).toHaveBeenCalled();
    });

    test('rejects completed attempt with 409', async () => {
      const doc = makeDoc({ status: 'completed' });
      Attempt.findOne.mockResolvedValue(doc);
      await request(app).put('/api/attempts/att-test-1').send({ answers: {} }).expect(409);
      expect(doc.save).not.toHaveBeenCalled();
    });

    test('returns 404 when not found', async () => {
      Attempt.findOne.mockResolvedValue(null);
      await request(app).put('/api/attempts/att-missing').send({}).expect(404);
    });
  });

  describe('POST /api/attempts/:id/complete', () => {
    test('marks attempt completed', async () => {
      const doc = makeDoc();
      Attempt.findOne.mockResolvedValue(doc);

      const res = await request(app)
        .post('/api/attempts/att-test-1/complete')
        .send({ answers: { 'stn-1': 'final' }, totalActiveMs: 12000 })
        .expect(200);

      expect(doc.status).toBe('completed');
      expect(doc.completedAt).toBeInstanceOf(Date);
      expect(doc.stations[0].answer).toBe('final');
      expect(doc.totalActiveMs).toBe(12000);
      expect(res.body.data.completedAt).toBeTruthy();
    });

    test('returns 404 when not found', async () => {
      Attempt.findOne.mockResolvedValue(null);
      await request(app).post('/api/attempts/att-missing/complete').send({}).expect(404);
    });
  });

  describe('GET /api/attempts', () => {
    test('rejects missing sessionId', async () => {
      await request(app).get('/api/attempts').expect(400);
    });

    test('lists attempts for session', async () => {
      Attempt.find.mockReturnValue({
        sort: jest.fn(() => ({
          limit: jest.fn(() => ({
            lean: jest.fn().mockResolvedValue([{ attemptId: 'att-1' }])
          }))
        }))
      });

      const res = await request(app).get('/api/attempts?sessionId=ses-1').expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(Attempt.find).toHaveBeenCalledWith({ sessionId: 'ses-1' });
    });
  });
});
