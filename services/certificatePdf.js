'use strict';

const fs = require('fs');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const config = require('../config');
const { drawGoldenSeal } = require('./certificateSeal');

const COLORS = {
  navy: '#0A1F44',
  navyLight: '#102A5C',
  gold: '#D4AF37',
  goldLight: '#E6C766',
  goldPale: '#FFFBF0',
  gray: '#6B7C93',
  grayDark: '#3A4A60',
  white: '#FFFFFF',
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function drawCornerFlourish(doc, x, y, flipX, flipY) {
  doc.save();
  doc.translate(x, y);
  doc.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  doc.strokeColor(COLORS.gold).lineWidth(1.5);
  doc.moveTo(0, 20).lineTo(0, 0).lineTo(20, 0).stroke();
  doc.strokeColor(COLORS.gold).lineWidth(0.75);
  doc.moveTo(0, 30).lineTo(0, 10).stroke();
  doc.restore();
}

/**
 * Generate a PDF buffer for the given Certificate document.
 * The PDF is regenerated on each download — no filesystem storage.
 */
async function generateCertificatePdfBuffer(cert) {
  const qrBuffer = await QRCode.toBuffer(cert.qrData, {
    type: 'png',
    width: 240,
    margin: 1,
    color: { dark: COLORS.navy, light: '#FFFFFF' },
    errorCorrectionLevel: 'M',
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      info: {
        Title: `ClinEx OSCE Certificate ${cert.certificateId}`,
        Author: config.appName,
        Subject: 'Certificate of Participation',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = 842;
    const H = 595;
    const CX = W / 2;

    /* Borders */
    doc.rect(18, 18, W - 36, H - 36).lineWidth(3).strokeColor(COLORS.navy).stroke();
    doc.rect(28, 28, W - 56, H - 56).lineWidth(1.5).strokeColor(COLORS.gold).stroke();

    /* Corner flourishes */
    drawCornerFlourish(doc, 40, 40, false, false);
    drawCornerFlourish(doc, W - 40, 40, true, false);
    drawCornerFlourish(doc, 40, H - 40, false, true);
    drawCornerFlourish(doc, W - 40, H - 40, true, true);

    /* Header: logo + branding */
    const logoX = 70;
    const logoY = 65;
    const logoR = 18;

    doc.circle(logoX, logoY, logoR).fillColor(COLORS.navy).fill();
    doc.rect(logoX - 3, logoY - 9, 6, 18).fillColor(COLORS.white).fill();
    doc.rect(logoX - 9, logoY - 3, 18, 6).fillColor(COLORS.white).fill();
    doc.strokeColor(COLORS.gold).lineWidth(2)
      .moveTo(logoX - 15, logoY + 14)
      .bezierCurveTo(logoX - 5, logoY + 18, logoX + 5, logoY + 18, logoX + 15, logoY + 14)
      .stroke();

    doc.font('Times-Bold').fontSize(22).fillColor(COLORS.navy).text('ClinEx', 100, 50);
    doc.font('Times-Bold').fontSize(22).fillColor(COLORS.gold).text('OSCE', 168, 50);
    doc.font('Times-Italic').fontSize(9).fillColor(COLORS.gray).text('Practice. Perform. Perfect.', 100, 78);

    /* Right: issue date */
    doc.font('Times-Roman').fontSize(10).fillColor(COLORS.gray)
      .text('Date of Issue', W - 60 - 140, 50, { width: 140, align: 'right' });
    doc.font('Times-Bold').fontSize(12).fillColor(COLORS.navy)
      .text(formatDate(cert.participationDate || cert.issuedAt), W - 60 - 140, 66, {
        width: 140, align: 'right',
      });

    /* Divider */
    doc.strokeColor(COLORS.gold).lineWidth(0.75).moveTo(60, 100).lineTo(W - 60, 100).stroke();
    doc.fillColor(COLORS.gold);
    doc.moveTo(CX, 96).lineTo(CX + 4, 100).lineTo(CX, 104).lineTo(CX - 4, 100).closePath().fill();

    /* Heading */
    doc.font('Times-Bold').fontSize(26).fillColor(COLORS.navy)
      .text('CERTIFICATE OF PARTICIPATION', 60, 118, {
        width: W - 120, align: 'center', characterSpacing: 1.5,
      });

    /* Statement */
    doc.font('Times-Italic').fontSize(13).fillColor(COLORS.gray)
      .text('This certificate is proudly presented to', 60, 165, {
        width: W - 120, align: 'center',
      });

    /* Candidate name */
    doc.font('Times-Bold').fontSize(38).fillColor(COLORS.navy)
      .text(cert.candidateName, 60, 200, { width: W - 120, align: 'center' });

    /* Flourish */
    doc.strokeColor(COLORS.gold).lineWidth(1).moveTo(CX - 90, 252).lineTo(CX + 90, 252).stroke();
    doc.fillColor(COLORS.gold);
    doc.moveTo(CX, 248).lineTo(CX + 4, 252).lineTo(CX, 256).lineTo(CX - 4, 252).closePath().fill();

    /* Recognition line */
    doc.font('Times-Italic').fontSize(13).fillColor(COLORS.gray)
      .text('in recognition of successful participation in the', 60, 268, {
        width: W - 120, align: 'center',
      });

    /* Programme title */
    doc.font('Times-Bold').fontSize(15).fillColor(COLORS.navy)
      .text(cert.programTitle, 60, 295, { width: W - 120, align: 'center' });

    /* Score line */
    if (cert.percentage != null && cert.classification) {
      const label = cert.classification.charAt(0).toUpperCase() + cert.classification.slice(1);
      doc.font('Times-Roman').fontSize(11).fillColor(COLORS.gold)
        .text(
          `${cert.examinationTitle}   •   Score: ${cert.percentage}%   •   ${label}`,
          60, 332, { width: W - 120, align: 'center' }
        );
    }

    /* Bottom divider */
    doc.strokeColor(COLORS.gold).lineWidth(0.75).moveTo(60, 368).lineTo(W - 60, 368).stroke();

    /* Bottom row */
    const bottomTop = 385;

    /* --- Signature (left) --- */
    const sigX = 60;
    const sigW = 200;

    const signatureAsset = config.certificate.signatureAsset;
    let renderedSignature = false;

    if (signatureAsset && fs.existsSync(signatureAsset)) {
      try {
        doc.image(signatureAsset, sigX, bottomTop + 5, {
          width: sigW, height: 50, fit: [sigW, 50],
        });
        renderedSignature = true;
      } catch (err) {
        console.warn(`[Certificate] Could not embed signature asset: ${err.message}`);
      }
    }

    if (!renderedSignature) {
      doc.font('Times-Italic').fontSize(24).fillColor(COLORS.navy)
        .text(
          cert.signatoryName || config.certificate.signatoryName,
          sigX, bottomTop + 10, { width: sigW, align: 'center' }
        );
    }

    doc.strokeColor(COLORS.grayDark).lineWidth(0.75)
      .moveTo(sigX, bottomTop + 55).lineTo(sigX + sigW, bottomTop + 55).stroke();

    doc.font('Times-Roman').fontSize(9).fillColor(COLORS.gray)
      .text(
        (cert.signatoryTitle || config.certificate.signatoryTitle).toUpperCase(),
        sigX, bottomTop + 62,
        { width: sigW, align: 'center', characterSpacing: 0.5 }
      );

    doc.font('Times-Roman').fontSize(8).fillColor(COLORS.gray)
      .text('DATE', sigX, bottomTop + 90);
    doc.font('Times-Bold').fontSize(11).fillColor(COLORS.navy)
      .text(formatDate(cert.participationDate || cert.issuedAt), sigX, bottomTop + 102);

    doc.font('Times-Roman').fontSize(8).fillColor(COLORS.gray)
      .text('CERTIFICATE ID', sigX, bottomTop + 128);
    doc.font('Courier-Bold').fontSize(11).fillColor(COLORS.navy)
      .text(cert.certificateId, sigX, bottomTop + 140);

    /* --- Golden seal (centre) --- */
    drawGoldenSeal(doc, CX, bottomTop + 60, 58, cert);

    /* --- QR (right) --- */
    const qrSize = 90;
    const qrX = W - 60 - qrSize;
    const qrY = bottomTop + 10;
    doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
    doc.font('Times-Italic').fontSize(8).fillColor(COLORS.gray)
      .text('Scan to verify', qrX, qrY + qrSize + 5, { width: qrSize, align: 'center' });

    /* Footer */
    doc.font('Times-Roman').fontSize(8).fillColor(COLORS.gray)
      .text(`Verify online: ${cert.qrData}`, 60, H - 48, {
        width: W - 120, align: 'center',
      });

    doc.end();
  });
}

module.exports = { generateCertificatePdfBuffer, formatDate, COLORS };
