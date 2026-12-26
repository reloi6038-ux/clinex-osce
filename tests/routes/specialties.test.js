'use strict';

jest.mock('../../models/Specialty', () => ({
  find: jest.fn(),
  findOne: jest.fn()
}));

const request = require('supertest');
const Specialty = require('../../models/Specialty');
const app = require('../../app');

describe('Specialty routes', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  test('GET /api/specialties lists active specialties', async () => {
    Specialty.find.mockReturnValue({
      sort: jest.fn(() => ({
        lean: jest.fn().mockResolvedValue([
          { name: 'Cardiology', slug: 'cardiology' },
          { name: 'Neurology', slug: 'neurology' }
        ])
      }))
    });

    const res = await request(app).get('/api/specialties').expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(Specialty.find).toHaveBeenCalledWith({ active: true });
  });

  test('GET /api/specialties/:slug returns one specialty', async () => {
    Specialty.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ name: 'Cardiology', slug: 'cardiology' })
    });

    const res = await request(app).get('/api/specialties/cardiology').expect(200);
    expect(res.body.data.slug).toBe('cardiology');
  });

  test('GET /api/specialties/:slug returns 404 when missing', async () => {
    Specialty.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    await request(app).get('/api/specialties/nope').expect(404);
  });

  test('filters by category query', async () => {
    Specialty.find.mockReturnValue({
      sort: jest.fn(() => ({ lean: jest.fn().mockResolvedValue([]) }))
    });
    await request(app).get('/api/specialties?category=Medical').expect(200);
    expect(Specialty.find).toHaveBeenCalledWith({ active: true, category: 'Medical' });
  });
});
