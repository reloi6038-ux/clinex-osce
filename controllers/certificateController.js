'use strict';

const certificateService = require('../services/certificateService');

async function create(req, res) {
  try {
    const { attemptId, sessionId, recipientName, overallScore, overallGrade } = req.body || {};

    const result = await certificateService.createCertificate({
      attemptId,
      sessionId,
      recipientName,
      overallScore: Number(overallScore),
      overallGrade
    });

    return res.status(201).json({
      success: true,
      message: 'Certificate created.',
      data: result
    });
  } catch (err) {
    const status = err.status || 500;
    console.error('[CertificateController] Create failed:', err.message);
    return res.status(status).json({ success: false, message: err.message || 'Failed to create certificate.' });
  }
}

async function verify(req, res) {
  try {
    const { slug } = req.params;
    const result = await certificateService.verifyBySlug(slug);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    console.error('[CertificateController] Verify failed:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to verify certificate.' });
  }
}

async function download(req, res) {
  try {
    const { certificateId } = req.params;
    const pdfBuffer = await certificateService.generateCertificatePDF(certificateId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="clinex-osce-' + certificateId + '.pdf"'
    );
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdfBuffer);
  } catch (err) {
    const status = err.status || 500;
    console.error('[CertificateController] Download failed:', err.message);
    if (status === 404) {
      return res.status(404).json({ success: false, message: 'Certificate not found.' });
    }
    return res.status(500).json({ success: false, message: 'Failed to generate PDF.' });
  }
}

async function preview(req, res) {
  try {
    const { certificateId } = req.params;
    const pdfBuffer = await certificateService.generateCertificatePDF(certificateId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="clinex-osce-' + certificateId + '.pdf"'
    );
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdfBuffer);
  } catch (err) {
    const status = err.status || 500;
    console.error('[CertificateController] Preview failed:', err.message);
    if (status === 404) {
      return res.status(404).json({ success: false, message: 'Certificate not found.' });
    }
    return res.status(500).json({ success: false, message: 'Failed to generate PDF.' });
  }
}
module.exports = { create, verify, download, preview };

