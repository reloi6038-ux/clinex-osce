'use strict';

require('dotenv').config();

const BASE = 'http://localhost:3000';
const SESSION_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const { connectDB, closeDB } = require('../config/database');
const { ApplicationSettings } = require('../models');

let passed = 0;
let failed = 0;

function check(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${message}`);
  }
}

function show(json) {
  return JSON.stringify(json).slice(0, 400);
}

async function api(path, { method = 'GET', body, session = SESSION_A } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { 'X-Session-Id': session } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function waitForServer() {
  for (let i = 0; i < 20; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok || res.status === 503) return;
    } catch (err) {
      // not up
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not respond. Start it with: npm run dev');
}

async function assessWithRetry(attemptId, maxAttempts = 6) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = await api(`/api/attempts/${attemptId}/assessment`, { method: 'POST' });
    if (res.status === 201 || res.status === 200) return res;
    if ([429, 503, 504].includes(res.status)) {
      console.log(`  Attempt ${i + 1}/${maxAttempts} returned ${res.status} — provider capacity. Waiting 15s...`);
      await new Promise((r) => setTimeout(r, 15000));
      continue;
    }
    return res;
  }
  return null;
}

async function main() {
  await waitForServer();
  console.log('Server is up.\n');

  /* ---------------------------------------------------------------- */
  /* Setup: lower min percentage for testing                           */
  /* ---------------------------------------------------------------- */

  await connectDB();
  const origSetting = await ApplicationSettings.findOne({
    key: 'certificates.minPercentageForCertificate',
  });
  const originalValue = origSetting ? origSetting.value : 50;
  await ApplicationSettings.updateOne(
    { key: 'certificates.minPercentageForCertificate' },
    { $set: { value: 0 } },
    { upsert: true }
  );
  await closeDB();
  console.log(`Test setup: minPercentage = 0 (was ${originalValue})\n`);

  try {
    /* ------------------------------------------------------------ */
    /* 1. Generate + attempt + submit + assess                       */
    /* ------------------------------------------------------------ */

    console.log('1. Generate, attempt, submit, assess');
    const gen = await api('/api/examinations/generate', {
      method: 'POST',
      body: {
        specialty: 'general-medicine',
        difficulty: 'easy',
        format: 'history-taking',
        stationCount: 1,
        stationDurationMinutes: 5,
      },
    });
    check(gen.status === 201, `generate returns 201 (got ${gen.status})`);
    const examinationId = gen.json.data.examinationId;
    const stationId = gen.json.data.stations[0].id;

    const start = await api(`/api/examinations/${examinationId}/attempts`, {
      method: 'POST',
      body: { stationId },
    });
    check(start.status === 201, `start attempt returns 201 (got ${start.status})`);
    const attemptId = start.json.data.attempt.id;

    /* 2. Early issue rejected while not assessed */
    console.log('\n2. Issue rejected on non-assessed attempt');
    const earlyIssue = await api('/api/certificates', {
      method: 'POST',
      body: { attemptId, candidateName: 'Test Candidate' },
    });
    check(earlyIssue.status === 409, `early issue returns 409 (got ${earlyIssue.status})`);

    const submit = await api(`/api/attempts/${attemptId}/submit`, {
      method: 'POST',
      body: {
        answers: {
          historyFindings: 'Detailed history obtained including onset, duration, character, radiation, associated symptoms, and red flags.',
          examinationFindings: 'Full vital signs and focused clinical examination performed.',
          differentialDiagnosis: 'Multiple differentials considered with the most likely prioritised.',
          investigations: 'Appropriate initial investigations requested.',
          management: 'Plan discussed with safety-netting and follow-up.',
        },
      },
    });
    check(submit.status === 200, `submit returns 200 (got ${submit.status})`);

    const assess = await assessWithRetry(attemptId);
    check(assess !== null && (assess.status === 201 || assess.status === 200), `assessment succeeds`);
    if (!assess) {
      console.log('Aborting.');
      process.exit(1);
    }
    console.log(`    Score: ${assess.json.data.assessment.percentage}% (${assess.json.data.assessment.classification})`);

    /* 3. Issue certificate */
    console.log('\n3. Issue certificate');
    const candidateName = 'Test Candidate';
    const issue = await api('/api/certificates', {
      method: 'POST',
      body: { attemptId, candidateName },
    });
    check(issue.status === 201, `issue returns 201 (got ${issue.status}) body=${issue.status !== 201 ? show(issue.json) : ''}`);
    const cert = issue.json.data.certificate;
    check(Boolean(cert && cert.certificateId), `certificateId present (${cert && cert.certificateId})`);
    check(cert.candidateName === candidateName, 'candidate name matches');
    check(issue.json.data.cached === false, 'cached is false on first issue');
    check(/^CLX-\d{4}-[A-F0-9]{8}$/.test(cert.certificateId), 'certificateId format is CLX-YYYY-XXXXXXXX');

    /* 4. Duplicate prevention */
    console.log('\n4. Duplicate prevention');
    const issue2 = await api('/api/certificates', {
      method: 'POST',
      body: { attemptId, candidateName },
    });
    check(issue2.status === 200, `second issue returns 200 (got ${issue2.status})`);
    check(issue2.json.data.cached === true, 'cached is true on second issue');
    check(issue2.json.data.certificate.certificateId === cert.certificateId, 'same certificate returned');

    /* 5. Download PDF */
    console.log('\n5. Download PDF');
    const downloadRes = await fetch(`${BASE}/api/certificates/${cert.certificateId}/download`);
    check(downloadRes.status === 200, `download returns 200 (got ${downloadRes.status})`);
    check(
      (downloadRes.headers.get('content-type') || '').startsWith('application/pdf'),
      `content-type is application/pdf (${downloadRes.headers.get('content-type')})`
    );
    const pdfBuf = await downloadRes.arrayBuffer();
    check(pdfBuf.byteLength > 5000, `PDF is non-trivial (${pdfBuf.byteLength} bytes)`);
    const pdfHeader = Buffer.from(pdfBuf.slice(0, 4)).toString('ascii');
    check(pdfHeader === '%PDF', `PDF header valid (${pdfHeader})`);
    const cd = downloadRes.headers.get('content-disposition') || '';
    check(cd.includes(cert.certificateId), 'Content-Disposition includes certificate ID');

    /* 6. Public verification */
    console.log('\n6. Public verification');
    const verifyRes = await fetch(`${BASE}/api/certificates/verify/${cert.certificateId}`);
    const verifyJson = await verifyRes.json();
    check(verifyRes.status === 200, `verify returns 200 (got ${verifyRes.status})`);
    check(verifyJson.data && verifyJson.data.valid === true, 'valid is true');
    check(verifyJson.data.candidateName === candidateName, 'verified candidate name matches');

    /* 7. Unknown certificate */
    console.log('\n7. Unknown certificate');
    const nfRes = await fetch(`${BASE}/api/certificates/verify/CLX-9999-NOTEXIST`);
    const nfJson = await nfRes.json();
    check(nfRes.status === 200, `unknown verify returns 200 (got ${nfRes.status})`);
    check(nfJson.data && nfJson.data.valid === false, 'valid is false');
    check(nfJson.data && nfJson.data.result === 'not-found', 'result is not-found');

    /* 8. Ownership */
    console.log('\n8. Ownership enforcement');
    const foreign = await api('/api/certificates', {
      method: 'POST',
      body: { attemptId, candidateName },
      session: SESSION_B,
    });
    check(foreign.status === 404, `other session gets 404 (got ${foreign.status})`);

    /* 9. Invalid name rejected */
    console.log('\n9. Invalid name rejected');
    const badName = await api('/api/certificates', {
      method: 'POST',
      body: { attemptId, candidateName: 'X' },
    });
    check(badName.status === 400, `short name returns 400 (got ${badName.status})`);

    /* 10. Session listing */
    console.log('\n10. Session certificates listing');
    const list = await api('/api/certificates');
    check(list.status === 200, `session list returns 200 (got ${list.status})`);
    check(
      list.json.data.certificates.some((c) => c.certificateId === cert.certificateId),
      'certificate in session list'
    );

    /* 11. Public metadata GET */
    console.log('\n11. Public metadata GET');
    const metaRes = await fetch(`${BASE}/api/certificates/${cert.certificateId}`);
    const metaJson = await metaRes.json();
    check(metaRes.status === 200, `metadata returns 200 (got ${metaRes.status})`);
    check(metaJson.data && metaJson.data.certificate && metaJson.data.certificate.certificateId === cert.certificateId, 'metadata matches');

    console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  } finally {
    // Restore original setting
    await connectDB();
    await ApplicationSettings.updateOne(
      { key: 'certificates.minPercentageForCertificate' },
      { $set: { value: originalValue } }
    );
    await closeDB();
    console.log(`\nTest teardown: minPercentage restored to ${originalValue}`);
  }

  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('Test crashed:', err.message);
  console.error(err.stack);
  try {
    await closeDB();
  } catch (e) { /* ignore */ }
  process.exit(1);
});
