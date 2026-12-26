'use strict';

jest.mock('../../services/geminiService', () => ({
  generateStations: jest.fn()
}));
jest.mock('../../services/assessmentService', () => ({
  assessStation: jest.fn(),
  computeGrade: jest.fn(() => 'Proficient')
}));
jest.mock('../../services/simulatedPatientService', () => ({
  chat: jest.fn()
}));

const request = require('supertest');
const geminiService = require('../../services/geminiService');
const assessmentService = require('../../services/assessmentService');
const simulatedPatientService = require('../../services/simulatedPatientService');
const app = require('../../app');

describe('Exam routes', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  describe('POST /api/exams/generate', () => {
    test('generates stations', async () => {
      geminiService.generateStations.mockResolvedValue([
        { id: 'ai-1', title: 'Station 1', difficulty: 'Moderate', scenario: 's', patient: {}, vitals: {}, tasks: ['t'] },
        { id: 'ai-2', title: 'Station 2', difficulty: 'Moderate', scenario: 's', patient: {}, vitals: {}, tasks: ['t'] }
      ]);

      const res = await request(app)
        .post('/api/exams/generate')
        .send({ specialty: 'Cardiology', count: 2, difficulty: 'Moderate' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(geminiService.generateStations).toHaveBeenCalledWith({
        specialty: 'Cardiology',
        count: 2,
        difficulty: 'Moderate'
      });
    });

    test('rejects missing specialty', async () => {
      const res = await request(app)
        .post('/api/exams/generate')
        .send({ count: 2 })
        .expect(400);
      expect(res.body.success).toBe(false);
      expect(geminiService.generateStations).not.toHaveBeenCalled();
    });

    test('returns 500 when service throws', async () => {
      geminiService.generateStations.mockRejectedValue(new Error('Gemini down'));
      const res = await request(app)
        .post('/api/exams/generate')
        .send({ specialty: 'Cardiology' })
        .expect(500);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/exams/assess', () => {
    const station = {
      title: 'Chest pain',
      scenario: '...',
      patient: { Name: 'A' },
      vitals: {},
      tasks: ['Take history']
    };

    test('assesses a station', async () => {
      assessmentService.assessStation.mockResolvedValue({
        score: 80,
        grade: 'Proficient',
        taskResults: [],
        strengths: [],
        missedPoints: [],
        recommendations: [],
        summary: 'ok'
      });

      const res = await request(app)
        .post('/api/exams/assess')
        .send({ specialty: 'Cardiology', station, answer: 'answer' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.score).toBe(80);
    });

    test('rejects missing station', async () => {
      await request(app).post('/api/exams/assess').send({ answer: 'a' }).expect(400);
    });

    test('rejects station without tasks', async () => {
      await request(app)
        .post('/api/exams/assess')
        .send({ station: { title: 'x', tasks: [] }, answer: 'a' })
        .expect(400);
    });
  });

  describe('POST /api/exams/simulated-patient', () => {
    const station = { title: 'x', scenario: 's', patient: { Name: 'A' } };

    test('returns patient reply', async () => {
      simulatedPatientService.chat.mockResolvedValue('Hello doctor');

      const res = await request(app)
        .post('/api/exams/simulated-patient')
        .send({ station, messages: [{ role: 'user', content: 'Hi' }] })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.reply).toBe('Hello doctor');
    });

    test('rejects empty messages', async () => {
      await request(app)
        .post('/api/exams/simulated-patient')
        .send({ station, messages: [] })
        .expect(400);
    });

    test('rejects too many messages', async () => {
      const messages = Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' }));
      await request(app)
        .post('/api/exams/simulated-patient')
        .send({ station, messages })
        .expect(400);
    });
  });
});
