'use strict';

jest.mock('../../models/Specialty', () => ({
  countDocuments: jest.fn()
}));
jest.mock('../../models/Attempt', () => ({
  countDocuments: jest.fn(),
  aggregate: jest.fn()
}));
jest.mock('../../models/Certificate', () => ({
  countDocuments: jest.fn()
}));

const mongoose = require('mongoose');
Object.defineProperty(mongoose.connection, 'readyState', {
  configurable: true,
  get: () => 1
});

const request = require('supertest');
const Specialty = require('../../models/Specialty');
const Attempt = require('../../models/Attempt');
const Certificate = require('../../models/Certificate');
const app = require('../../app');

describe('GET /api/stats', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    Specialty.countDocuments.mockResolvedValue(22);
    Attempt.countDocuments.mockResolvedValue(5);
    Certificate.countDocuments.mockResolvedValue(3);
    Attempt.aggregate.mockResolvedValue([{ _id: null, total: 15 }]);
  });

  test('returns public stats without auth', async () => {
    const res = await request(app).get('/api/stats').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual(expect.objectContaining({
      specialties: 22,
      examsCompleted: 5,
      certificatesIssued: 3,
      stationsGenerated: 15,
      databaseConnected: true
    }));
  });

  test('handles empty DB gracefully', async () => {
    Specialty.countDocuments.mockResolvedValue(0);
    Attempt.countDocuments.mockResolvedValue(0);
    Certificate.countDocuments.mockResolvedValue(0);
    Attempt.aggregate.mockResolvedValue([]);

    const res = await request(app).get('/api/stats').expect(200);
    expect(res.body.data.stationsGenerated).toBe(0);
    expect(res.body.data.examsCompleted).toBe(0);
    expect(res.body.data.specialties).toBe(22); // fallback to seed count
  });

  test('includes a timestamp', async () => {
    const res = await request(app).get('/api/stats').expect(200);
    expect(res.body.data.timestamp).toBeTruthy();
  });
});
