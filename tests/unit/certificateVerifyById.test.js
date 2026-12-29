'use strict';

jest.mock('../../models/Certificate', () => ({
  findOne: jest.fn()
}));
jest.mock('../../models/Verification', () => ({
  updateOne: jest.fn(),
  findOne: jest.fn()
}));

const Certificate = require('../../models/Certificate');
const Verification = require('../../models/Verification');
const { verifyBySlug } = require('../../services/certificateService');

function fakeCert() {
  return {
    certificateId: 'cert-abc-123',
    verificationSlug: 'slug-abc',
    recipientName: 'Dr. Jane Smith',
    specialty: 'Cardiology',
    overallScore: 78,
    overallGrade: 'Proficient',
    issuedAt: new Date('2026-01-01T00:00:00Z'),
    stationCount: 2
  };
}

describe('verifyBySlug — accepts slug or certificateId', () => {
  test('matches slug on first query — short-circuits', async () => {
    Certificate.findOne.mockReturnValueOnce({
      lean: () => Promise.resolve(fakeCert())
    });
    Verification.updateOne.mockResolvedValue({});
    Verification.findOne.mockReturnValue({
      lean: () => Promise.resolve({ verifications: 1 })
    });

    const result = await verifyBySlug('slug-abc');

    expect(result.valid).toBe(true);
    expect(Certificate.findOne).toHaveBeenCalledTimes(1);
  });

  test('falls back to certificateId when slug not found', async () => {
    Certificate.findOne
      .mockReturnValueOnce({ lean: () => Promise.resolve(null) })
      .mockReturnValueOnce({ lean: () => Promise.resolve(fakeCert()) });
    Verification.updateOne.mockResolvedValue({});
    Verification.findOne.mockReturnValue({
      lean: () => Promise.resolve({ verifications: 3 })
    });

    const result = await verifyBySlug('cert-abc-123');

    expect(result.valid).toBe(true);
    expect(result.certificate.recipientName).toBe('Dr. Jane Smith');
    expect(Certificate.findOne).toHaveBeenCalledTimes(2);
    expect(Verification.updateOne).toHaveBeenCalledWith(
      { verificationSlug: 'slug-abc' },
      expect.objectContaining({ $inc: { verifications: 1 } })
    );
  });

  test('returns invalid when neither slug nor certId matches', async () => {
    Certificate.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
    const result = await verifyBySlug('bogus-input');
    expect(result).toEqual({ valid: false });
    expect(Certificate.findOne).toHaveBeenCalledTimes(2);
  });

  test('trims whitespace from input', async () => {
    Certificate.findOne.mockReturnValueOnce({
      lean: () => Promise.resolve(fakeCert())
    });
    Verification.updateOne.mockResolvedValue({});
    Verification.findOne.mockReturnValue({
      lean: () => Promise.resolve({ verifications: 1 })
    });
    const result = await verifyBySlug('  slug-abc  ');
    expect(result.valid).toBe(true);
  });
});
