'use strict';

const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const config = require('../config');
const Certificate = require('../models/Certificate');
const Verification = require('../models/Verification');
const Attempt = require('../models/Attempt');

/* ------------------------------------------------------------------ */
/* ID generation                                                       */
/* ------------------------------------------------------------------ */

function generateCertificateId() {
  return 'cert-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
}

function generateVerificationSlug() {
  return crypto.randomBytes(6).toString('base64url');
}

/* ------------------------------------------------------------------ */
/* Verification URL                                                    */
/* ------------------------------------------------------------------ */

function buildVerifyUrl(slug) {
  const base = (config.appUrl || 'http://localhost:3000').replace(/\/+$/, '');
  return base + '/verify?slug=' + encodeURIComponent(slug);
}

/* ------------------------------------------------------------------ */
/* Create certificate record                                           */
/* ------------------------------------------------------------------ */

async function createCertificate({ attemptId, sessionId, recipientName, overallScore, overallGrade }) {
  if (!attemptId || typeof attemptId !== 'string') {
    throw Object.assign(new Error('attemptId is required.'), { status: 400 });
  }
  if (!recipientName || typeof recipientName !== 'string' || !recipientName.trim()) {
    throw Object.assign(new Error('recipientName is required.'), { status: 400 });
  }
  if (typeof overallScore !== 'number' || overallScore < 0 || overallScore > 100) {
    throw Object.assign(new Error('overallScore must be a number between 0 and 100.'), { status: 400 });
  }

  const minScore = 50;
  if (overallScore < minScore) {
    throw Object.assign(
      new Error('Score too low for certificate (minimum ' + minScore + '%).'),
      { status: 400 }
    );
  }

  const attempt = await Attempt.findOne({ attemptId }).lean();
  if (!attempt) {
    throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  }
  if (attempt.status !== 'completed') {
    throw Object.assign(new Error('Attempt must be completed before a certificate is issued.'), { status: 400 });
  }

  const certificateId = generateCertificateId();
  const verificationSlug = generateVerificationSlug();
  const grade = String(overallGrade || 'Proficient');

  const cert = await Certificate.create({
    certificateId,
    verificationSlug,
    attemptId,
    sessionId: sessionId || attempt.sessionId,
    recipientName: recipientName.trim().slice(0, 100),
    specialty: attempt.specialty,
    overallScore: Math.round(overallScore),
    overallGrade: grade,
    stationCount: (attempt.stations || []).length,
    durationMs: attempt.durationMs || 0,
    issuedAt: new Date(),
    qrData: ''
  });

  await Verification.create({
    verificationSlug,
    certificateId,
    verifications: 0,
    lastVerifiedAt: null
  });

  return {
    certificateId: cert.certificateId,
    verificationSlug: cert.verificationSlug,
    recipientName: cert.recipientName,
    specialty: cert.specialty,
    overallScore: cert.overallScore,
    overallGrade: cert.overallGrade,
    issuedAt: cert.issuedAt,
    downloadUrl: '/api/certificates/' + cert.certificateId + '/download',
    verifyUrl: buildVerifyUrl(cert.verificationSlug)
  };
}

/* ------------------------------------------------------------------ */
/* Verify by slug (public)                                             */
/* ------------------------------------------------------------------ */

async function verifyBySlug(identifier) {
  if (!identifier || typeof identifier !== 'string') return { valid: false };
  const trimmed = identifier.trim();
  if (!trimmed) return { valid: false };

  // Try slug first (QR codes use slug); fall back to certificateId (printed on certs)
  let cert = await Certificate.findOne({ verificationSlug: trimmed }).lean();
  if (!cert) {
    cert = await Certificate.findOne({ certificateId: trimmed }).lean();
  }
  if (!cert) return { valid: false };

  const slug = cert.verificationSlug;

  await Verification.updateOne(
    { verificationSlug: slug },
    { $inc: { verifications: 1 }, $set: { lastVerifiedAt: new Date() } }
  );

  const verification = await Verification.findOne({ verificationSlug: slug }).lean();

  return {
    valid: true,
    certificate: {
      certificateId: cert.certificateId,
      recipientName: cert.recipientName,
      specialty: cert.specialty,
      overallScore: cert.overallScore,
      overallGrade: cert.overallGrade,
      issuedAt: cert.issuedAt,
      stationCount: cert.stationCount || 0,
      verificationCount: verification ? verification.verifications : 1
    }
  };
}

/* ------------------------------------------------------------------ */
/* Golden seal vector drawing                                          */
/* ------------------------------------------------------------------ */

function drawSeal(doc, cx, cy, r) {
  const gold = '#D4AF37';
  doc.circle(cx, cy, r).lineWidth(2).stroke(gold);
  doc.circle(cx, cy, r - 5).lineWidth(1).stroke(gold);
  doc.circle(cx, cy, r * 0.72).lineWidth(1).stroke(gold);

  const starOuter = r * 0.42;
  const starInner = starOuter * 0.4;
  const points = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (Math.PI / 5) * i;
    const rad = i % 2 === 0 ? starOuter : starInner;
    points.push([cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad]);
  }
  doc.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    doc.lineTo(points[i][0], points[i][1]);
  }
  doc.closePath().fill(gold);
}

/* ------------------------------------------------------------------ */
/* PDF generation                                                      */
/* ------------------------------------------------------------------ */

async function generateCertificatePDF(certificateId) {
  const cert = await Certificate.findOne({ certificateId }).lean();
  if (!cert) {
    throw Object.assign(new Error('Certificate not found.'), { status: 404 });
  }

  const verifyUrl = buildVerifyUrl(cert.verificationSlug);
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 400,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0A1F44', light: '#FFFFFF' }
  });
  const qrBuffer = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      info: {
        Title: 'ClinEx OSCE Certificate — ' + cert.recipientName,
        Author: 'ClinEx OSCE',
        Subject: 'OSCE Examination Certificate',
        Keywords: cert.certificateId
      }
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(new Error('PDF stream error: ' + err.message)));

    try {

    const W = doc.page.width;
    const H = doc.page.height;

    /* Background */
    doc.rect(0, 0, W, H).fill('#FBF9F3');

    /* Borders */
    doc.rect(24, 24, W - 48, H - 48).lineWidth(2).stroke('#D4AF37');
    doc.rect(32, 32, W - 64, H - 64).lineWidth(0.5).stroke('#D4AF37');

    /* Header */
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F8B8B')
       .text('CLINEX OSCE', 0, 62, { width: W, align: 'center', characterSpacing: 3 });
    doc.font('Helvetica').fontSize(8).fillColor('#6B7C93')
       .text('PRACTICE. PERFORM. PERFECT YOUR CLINICAL SKILLS.', 0, 80, { width: W, align: 'center', characterSpacing: 1.5 });

    /* Title */
    doc.font('Times-Bold').fontSize(34).fillColor('#0A1F44')
       .text('Certificate of Completion', 0, 105, { width: W, align: 'center' });
    doc.moveTo(W / 2 - 60, 152).lineTo(W / 2 + 60, 152).lineWidth(1).stroke('#D4AF37');

    /* Intro */
    doc.font('Helvetica').fontSize(13).fillColor('#3A4A60')
       .text('This is to certify that', 0, 168, { width: W, align: 'center' });

    /* Recipient */
    doc.font('Times-BoldItalic').fontSize(40).fillColor('#0A1F44')
       .text(cert.recipientName, 0, 190, { width: W, align: 'center' });

    /* Body */
    doc.font('Helvetica').fontSize(13).fillColor('#3A4A60')
       .text('has successfully completed an Objective Structured Clinical Examination in', 0, 250, { width: W, align: 'center' });

    doc.font('Times-Bold').fontSize(22).fillColor('#0F8B8B')
       .text(cert.specialty, 0, 274, { width: W, align: 'center' });

    /* Score line */
    doc.font('Helvetica').fontSize(12).fillColor('#3A4A60')
       .text(
         'with an overall score of ' + cert.overallScore + '% \u2014 ' + cert.overallGrade,
         0, 312, { width: W, align: 'center' }
       );

    /* Bottom row: QR / Seal / Signature */
    const bottomY = 400;

    /* QR code (left) */
    const qrSize = 80;
    const qrX = 90;
    doc.image(qrBuffer, qrX, bottomY, { width: qrSize, height: qrSize });
    doc.font('Helvetica').fontSize(7).fillColor('#6B7C93')
       .text('Scan to verify', qrX, bottomY + qrSize + 4, { width: qrSize, align: 'center' });

    /* Seal (center) */
    drawSeal(doc, W / 2, bottomY + 40, 42);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#D4AF37')
       .text('OFFICIAL SEAL', W / 2 - 60, bottomY + 90, { width: 120, align: 'center', characterSpacing: 1.5 });

    /* Signature (right) */
    const sigX = W - 250;
    const sigY = bottomY + 46;
    doc.moveTo(sigX, sigY).lineTo(sigX + 160, sigY).lineWidth(0.8).stroke('#0A1F44');
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0A1F44')
       .text(config.certificate.signatoryName || 'Authorized Signatory', sigX, sigY + 6, { width: 160, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#6B7C93')
       .text(config.certificate.signatoryTitle || 'Authorized Signatory', sigX, sigY + 22, { width: 160, align: 'center' });

    /* Footer — IDs and date */
    const issuedStr = new Date(cert.issuedAt).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric'
    });

    doc.font('Helvetica').fontSize(8).fillColor('#6B7C93')
       .text('Certificate ID: ' + cert.certificateId, 40, H - 46, { width: W - 80, align: 'left' });
    doc.font('Helvetica').fontSize(8).fillColor('#6B7C93')
       .text('Issued on ' + issuedStr, 40, H - 46, { width: W - 80, align: 'right' });

    doc.end();
    } catch (err) {
      reject(new Error('PDF draw error: ' + err.message));
    }
  });
}

module.exports = {
  createCertificate,
  verifyBySlug,
  generateCertificatePDF,
  buildVerifyUrl
};


