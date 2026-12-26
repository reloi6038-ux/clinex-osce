'use strict';

/*
 * ClinEx OSCE — Integration smoke test.
 * Walks the full flow: health → specialties → attempt CRUD → certificate → PDF.
 * Uses Node 18+ built-in fetch.
 *
 * Run:  node scripts/test-flow.js
 * Env:  APP_URL (defaults to http://localhost:3000)
 */

const BASE = process.env.APP_URL || 'http://localhost:3000';
const startTime = Date.now();

let passCount = 0;
let failCount = 0;

async function step(name, fn) {
  try {
    const result = await fn();
    console.log('  \u2713 ' + name);
    passCount += 1;
    return result;
  } catch (err) {
    console.error('  \u2717 ' + name + ' — ' + err.message);
    failCount += 1;
    throw err;
  }
}

async function main() {
  const sessionId = 'ses-smoke-' + Date.now().toString(36);

  console.log('');
  console.log('ClinEx OSCE — Integration Smoke Test');
  console.log('  Target:  ' + BASE);
  console.log('  Session: ' + sessionId);
  console.log('');

  /* 1. Health */
  await step('GET /api/health', async () => {
    const r = await fetch(BASE + '/api/health');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.success) throw new Error('success=false');
    return b;
  });

  /* 2. Specialties */
  await step('GET /api/specialties (expect >= 22)', async () => {
    const r = await fetch(BASE + '/api/specialties');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.success || !Array.isArray(b.data)) throw new Error('bad response shape');
    if (b.data.length < 22) throw new Error('only ' + b.data.length + ' specialties');
    return b.data;
  });

  /* 3. Create attempt */
  const attempt = await step('POST /api/attempts (create)', async () => {
    const r = await fetch(BASE + '/api/attempts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        specialty: 'Cardiology',
        difficulty: 'Moderate',
        durationMs: 600000,
        generatedBy: 'smoke-test',
        stations: [{
          _uid: 'stn-smoke-1',
          title: 'Smoke Test Station',
          difficulty: 'Moderate',
          scenario: 'Test scenario.',
          patient: { Name: 'Test Patient', Age: 45 },
          vitals: { 'Blood Pressure': '120/80' },
          tasks: ['Task 1', 'Task 2']
        }]
      })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.success || !b.data || !b.data.attemptId) throw new Error('no attemptId');
    return b.data;
  });

  /* 4. PUT — autosave */
  await step('PUT /api/attempts/:id (autosave)', async () => {
    const r = await fetch(BASE + '/api/attempts/' + attempt.attemptId, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: { 'stn-smoke-1': 'Autosaved answer.' },
        totalActiveMs: 120000
      })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  });

  /* 5. Complete */
  await step('POST /api/attempts/:id/complete', async () => {
    const r = await fetch(BASE + '/api/attempts/' + attempt.attemptId + '/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: { 'stn-smoke-1': 'Final answer text from smoke test.' },
        totalActiveMs: 300000
      })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  });

  /* 6. GET attempt — verify state */
  await step('GET /api/attempts/:id (completed + answer persisted)', async () => {
    const r = await fetch(BASE + '/api/attempts/' + attempt.attemptId);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.data) throw new Error('no data');
    if (b.data.status !== 'completed') throw new Error('status=' + b.data.status);
    if (!b.data.stations || !b.data.stations[0] || !String(b.data.stations[0].answer).includes('Final')) {
      throw new Error('answer not persisted');
    }
    return b.data;
  });

  /* 7. Certificate */
  const cert = await step('POST /api/certificates', async () => {
    const r = await fetch(BASE + '/api/certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId: attempt.attemptId,
        sessionId,
        recipientName: 'Smoke Test User',
        overallScore: 72,
        overallGrade: 'Proficient'
      })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.success || !b.data || !b.data.certificateId) throw new Error('no certificateId');
    return b.data;
  });

  /* 8. Verify cert */
  await step('GET /api/certificates/verify/:slug', async () => {
    const r = await fetch(BASE + '/api/certificates/verify/' + cert.verificationSlug);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (!b.data || !b.data.valid) throw new Error('valid=false');
    if (b.data.certificate.recipientName !== 'Smoke Test User') throw new Error('name mismatch');
    return b.data;
  });

  /* 9. PDF download */
  await step('GET /api/certificates/:id/download (PDF)', async () => {
    const r = await fetch(BASE + '/api/certificates/' + cert.certificateId + '/download');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ct = r.headers.get('content-type') || '';
    if (ct.indexOf('pdf') === -1) throw new Error('content-type=' + ct);
    const buf = await r.arrayBuffer();
    if (buf.byteLength < 1000) throw new Error('PDF too small: ' + buf.byteLength + 'B');
    return buf.byteLength;
  });

  /* 10. Verify invalid slug returns valid:false (not 500) */
  await step('GET /api/certificates/verify/doesnotexist', async () => {
    const r = await fetch(BASE + '/api/certificates/verify/doesnotexist');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json();
    if (b.data && b.data.valid === true) throw new Error('bogus slug returned valid=true');
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('');
  console.log('  Passed: ' + passCount + '  Failed: ' + failCount + '  Elapsed: ' + elapsed + 's');
  console.log('');
  console.log('  NOTE: test data remains in the DB.');
  console.log('  Session ID: ' + sessionId);
  console.log('  Clear via Atlas UI or by removing the two documents manually.');
  console.log('');
}

main().catch(() => {
  console.log('');
  console.log('  Test aborted — fix the failure above and re-run.');
  console.log('');
  process.exit(1);
});
