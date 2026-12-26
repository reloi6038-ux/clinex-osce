'use strict';

jest.mock('../../models/Certificate', () => ({
  create: jest.fn(),
  findOne: jest.fn()
}));
jest.mock('../../models/Verification', () => ({
  create: jest.fn(),
  updateOne: jest.fn(),
  findOne: jest.fn()
}));
jest.mock('../../models/Attempt', () => ({
  findOne: jest.fn()
}));

const config = require('../../config');
const Certificate = require('../../models/Certificate');
const Verification = require('../../models/Verification');
const Attempt = require('../../models/Attempt');
const certificateService = require('../../services/certificateService');

const { createCertificate, verifyBySlug, generateCertificatePDF, buildVerifyUrl } = certificateService;

function makeAttempt(overrides = {}) {
  return {
    attemptId: 'att-test-1',
    sessionId: 'ses-test-1',
    specialty: 'Cardiology',
    status: 'completed',
    durationMs: 600000,
    stations: [{ uid: 's1', answer: 'x' }],
    ...overrides
  };
}

describe('certificateService', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  test('buildVerifyUrl encodes slug', () => {
    const base = (config.appUrl || 'http://localhost:3000').replace(/\/+$/, '');
    expect(buildVerifyUrl('abc')).toBe(base + '/verify?slug=abc');
    expect(buildVerifyUrl('a b')).toBe(base + '/verify?slug=a%20b');
  });

  describe('createCertificate', () => {
    test('rejects missing attemptId', async () => {
      await expect(createCertificate({ recipientName: 'A', overallScore: 70 }))
        .rejects.toMatchObject({ status: 400 });
    });

    test('rejects missing recipientName', async () => {
      await expect(createCertificate({ attemptId: 'att-1', overallScore: 70 }))
        .rejects.toMatchObject({ status: 400 });
    });

    test('rejects score below minimum', async () => {
      await expect(createCertificate({ attemptId: 'att-1', recipientName: 'A', overallScore: 40 }))
        .rejects.toMatchObject({ status: 400 });
    });

    test('rejects when attempt not found', async () => {
      Attempt.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
      await expect(createCertificate({ attemptId: 'att-1', recipientName: 'A', overallScore: 70 }))
        .rejects.toMatchObject({ status: 404 });
    });

    test('rejects when attempt not completed', async () => {
      Attempt.findOne.mockReturnValue({
        lean: () => Promise.resolve(makeAttempt({ status: 'running' }))
      });
      await expect(createCertificate({ attemptId: 'att-test-1', recipientName: 'A', overallScore: 70 }))
        .rejects.toMatchObject({ status: 400 });
    });

    test('creates certificate and verification records', async () => {
      Attempt.findOne.mockReturnValue({ lean: () => Promise.resolve(makeAttempt()) });
      Certificate.create.mockImplementation(async (doc) => ({ ...doc }));
      Verification.create.mockResolvedValue({});

      const result = await createCertificate({
        attemptId: 'att-test-1',
        sessionId: 'ses-test-1',
        recipientName: 'Dr. Jane Smith',
        overallScore: 78,
        overallGrade: 'Proficient'
      });

      expect(result.certificateId).toMatch(/^cert-/);
      expect(result.verificationSlug.length).toBeGreaterThan(0);
      expect(result.recipientName).toBe('Dr. Jane Smith');
      expect(result.overallScore).toBe(78);
      expect(result.overallGrade).toBe('Proficient');
      expect(result.downloadUrl).toBe('/api/certificates/' + result.certificateId + '/download');
      expect(result.verifyUrl).toContain('/verify?slug=');
      expect(Certificate.create).toHaveBeenCalledTimes(1);
      expect(Verification.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyBySlug', () => {
    test('returns valid false when slug missing', async () => {
      await expect(verifyBySlug()).resolves.toEqual({ valid: false });
      await expect(verifyBySlug('')).resolves.toEqual({ valid: false });
    });

    test('returns valid false when not found', async () => {
      Certificate.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
      await expect(verifyBySlug('missing')).resolves.toEqual({ valid: false });
    });

    test('returns certificate and increments counter', async () => {
      Certificate.findOne.mockReturnValue({
        lean: () => Promise.resolve({
          certificateId: 'cert-1',
          verificationSlug: 'slug1',
          recipientName: 'Jane',
          specialty: 'Cardiology',
          overallScore: 78,
          overallGrade: 'Proficient',
          issuedAt: new Date(),
          stationCount: 2
        })
      });
      Verification.updateOne.mockResolvedValue({});
      Verification.findOne.mockReturnValue({
        lean: () => Promise.resolve({ verifications: 5 })
      });

      const result = await verifyBySlug('slug1');

      expect(result.valid).toBe(true);
      expect(result.certificate.recipientName).toBe('Jane');
      expect(result.certificate.verificationCount).toBe(5);
      expect(Verification.updateOne).toHaveBeenCalledTimes(1);
    });
  });

  describe('generateCertificatePDF', () => {
    test('rejects when certificate not found', async () => {
      Certificate.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
      await expect(generateCertificatePDF('cert-missing')).rejects.toMatchObject({ status: 404 });
    });

    test('produces a valid PDF buffer with QR code', async () => {
      Certificate.findOne.mockReturnValue({
        lean: () => Promise.resolve({
          certificateId: 'cert-test-1',
          verificationSlug: 'slug-test',
          recipientName: 'Dr. Jane Smith',
          specialty: 'Cardiology',
          overallScore: 78,
          overallGrade: 'Proficient',
          stationCount: 2,
          issuedAt: new Date('2026-01-01T00:00:00Z')
        })
      });

      const buffer = await generateCertificatePDF('cert-test-1');

      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(1000);
      expect(buffer.slice(0, 5).toString()).toBe('%PDF-');
    });
  });
});
