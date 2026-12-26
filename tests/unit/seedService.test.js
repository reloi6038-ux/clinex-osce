'use strict';

jest.mock('../../models/Specialty', () => ({
  estimatedDocumentCount: jest.fn(),
  bulkWrite: jest.fn()
}));

const Specialty = require('../../models/Specialty');
const { seedSpecialties, SEED_SPECIALTIES } = require('../../services/seedService');

describe('seedService', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  test('SEED_SPECIALTIES contains 22 entries with valid slugs', () => {
    expect(Array.isArray(SEED_SPECIALTIES)).toBe(true);
    expect(SEED_SPECIALTIES).toHaveLength(22);

    const slugs = SEED_SPECIALTIES.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(22);

    SEED_SPECIALTIES.forEach((s) => {
      expect(typeof s.name).toBe('string');
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.slug).toMatch(/^[a-z0-9-]+$/);
      expect(typeof s.category).toBe('string');
      expect(s.category.length).toBeGreaterThan(0);
    });

    const obgyn = SEED_SPECIALTIES.find((s) => s.slug === 'obstetrics-gynaecology');
    expect(obgyn).toBeTruthy();
    expect(obgyn.category).toBe("Women's Health");
  });

  test('seedSpecialties inserts when empty', async () => {
    Specialty.estimatedDocumentCount
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(22);
    Specialty.bulkWrite.mockResolvedValue({ upsertedCount: 22 });

    const result = await seedSpecialties();

    expect(result).toEqual({ inserted: 22, total: 22 });
    expect(Specialty.bulkWrite).toHaveBeenCalledTimes(1);

    const ops = Specialty.bulkWrite.mock.calls[0][0];
    expect(Array.isArray(ops)).toBe(true);
    expect(ops).toHaveLength(22);
    expect(ops[0].updateOne.filter.slug).toBeTruthy();
    expect(ops[0].updateOne.upsert).toBe(true);
  });

  test('seedSpecialties skips when already seeded', async () => {
    Specialty.estimatedDocumentCount.mockResolvedValue(22);

    const result = await seedSpecialties();

    expect(result).toEqual({ inserted: 0, total: 22 });
    expect(Specialty.bulkWrite).not.toHaveBeenCalled();
  });
});
