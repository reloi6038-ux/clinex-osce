'use strict';

require('dotenv').config();

const mongoose = require('mongoose');
const config = require('../config');
const { connectDB, closeDB } = require('../config/database');
const { ExaminationAttempt } = require('../models');

const BASE = 'http://localhost:3000';
const SESSION_A = '33333333-3333-4333-8333-333333333333';
const SESSION_B = '44444444-4444-4444-8444-444444444444';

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
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Server did not respond. Start it with: npm run dev');
}

async function main() {
  await waitForServer();
  console.log('Server is up.');
  console.log('');

  /* -------------------------------------------------------------- */
  /* 1. Generate an examination                                     */
  /* -------------------------------------------------------------- */

  console.log('1. Generate examination');
  const gen = await api('/api/examinations/generate', {
    method: 'POST',
    body: {
      specialty: 'general-medicine',
      difficulty: 'easy',
      format: 'history-taking',
      stationCount: 2,
      stationDurationMinutes: 5,
    },
  });

  check(gen.status === 201, `POST /api/examinations/generate returns 201 (got ${gen.status})`);
  const examinationId = gen.json && gen.json.data && gen.json.data.examinationId;
  const stations = (gen.json && gen.json.data && gen.json.data.stations) || [];
  check(Boolean(examinationId), 'examinationId present');
  check(stations.length === 2, `2 stations returned (got ${stations.length})`);
  check(
    stations.every((s) => !s.assessmentChecklist),
    'answer key excluded by default'
  );

  /* -------------------------------------------------------------- */
  /* 2. Start attempt on station 1 (auto-pick next)                 */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('2. Start attempt on station 1 (auto-pick)');
  const start1 = await api(`/api/examinations/${examinationId}/attempts`, {
    method: 'POST',
    body: {},
  });
  check(start1.status === 201, `start attempt returns 201 (got ${start1.status})`);
  const attempt1 = start1.json && start1.json.data && start1.json.data.attempt;
  check(Boolean(attempt1 && attempt1.id), 'attempt id returned');
  check(attempt1 && attempt1.status === 'in-progress', 'attempt status is in-progress');
  check(start1.json && start1.json.data && start1.json.data.resumed === false, 'not resumed on first start');
  check(
    attempt1 && attempt1.remainingSeconds > 0 && attempt1.remainingSeconds <= 300,
    `remainingSeconds within 0..300 (got ${attempt1 && attempt1.remainingSeconds})`
  );
  check(
    attempt1 && String(attempt1.stationId) === String(stations[0].id),
    'auto-picked the first station in order'
  );

  /* -------------------------------------------------------------- */
  /* 3. Resume same station returns the same attempt                */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('3. Resume same station');
  const start1b = await api(`/api/examinations/${examinationId}/attempts`, {
    method: 'POST',
    body: { stationId: stations[0].id },
  });
  check(start1b.status === 200, `resume returns 200 (got ${start1b.status})`);
  check(
    start1b.json.data.resumed === true && start1b.json.data.attempt.id === attempt1.id,
    'same attempt returned with resumed=true'
  );

  /* -------------------------------------------------------------- */
  /* 4. Autosave progress                                           */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('4. Autosave progress');
  const patch = await api(`/api/attempts/${attempt1.id}`, {
    method: 'PATCH',
    body: {
      answers: { historyFindings: 'Central chest pain for 2 hours, radiating to left arm.' },
      notes: 'Ask about sweating, nausea, past cardiac history.',
    },
  });
  check(patch.status === 200, `PATCH returns 200 (got ${patch.status})`);
  check(
    patch.json.data.attempt.candidateAnswers.historyFindings.startsWith('Central chest pain'),
    'historyFindings persisted'
  );
  check(patch.json.data.attempt.candidateNotes.includes('sweating'), 'notes persisted');
  check(patch.json.data.attempt.status === 'in-progress', 'status still in-progress');

  /* -------------------------------------------------------------- */
  /* 5. Ownership: session B cannot read session A's attempt        */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('5. Ownership enforcement');
  const foreign = await api(`/api/attempts/${attempt1.id}`, {
    method: 'GET',
    session: SESSION_B,
  });
  check(foreign.status === 404, `other session gets 404 (got ${foreign.status})`);

  /* -------------------------------------------------------------- */
  /* 6. Submit attempt                                              */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('6. Submit attempt');
  const submit = await api(`/api/attempts/${attempt1.id}/submit`, {
    method: 'POST',
    body: {
      answers: {
        historyFindings: 'Central chest pain for 2 hours, radiating to left arm. Sweating and nausea present.',
        differentialDiagnosis: 'Acute coronary syndrome; aortic dissection; pulmonary embolism.',
      },
    },
  });
  check(submit.status === 200, `submit returns 200 (got ${submit.status})`);
  const submitted = submit.json.data.attempt;
  check(submitted.status === 'submitted', 'status is submitted');
  check(submitted.autoSubmitted === false, 'autoSubmitted is false (manual submit within deadline)');
  check(submitted.submittedAt !== null, 'submittedAt set');
  check(submitted.assessmentPending === true, 'assessmentPending is true');
  check(
    submitted.candidateAnswers.historyFindings.includes('nausea'),
    'submit payload merged with earlier autosave'
  );
  check(submitted.autoSubmitted === false && submitted.timeSpentSeconds >= 0, 'timeSpentSeconds computed');

  /* -------------------------------------------------------------- */
  /* 7. Second start picks station 2                                */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('7. Start attempt on next station');
  const start2 = await api(`/api/examinations/${examinationId}/attempts`, {
    method: 'POST',
    body: {},
  });
  check(start2.status === 201, `second start returns 201 (got ${start2.status})`);
  check(
    String(start2.json.data.attempt.stationId) === String(stations[1].id),
    'auto-picked station 2'
  );

  /* -------------------------------------------------------------- */
  /* 8. Third start returns 409 NO_STATIONS_LEFT                    */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('8. All stations attempted');
  const start3 = await api(`/api/examinations/${examinationId}/attempts`, {
    method: 'POST',
    body: {},
  });
  check(start3.status === 409, `third start returns 409 (got ${start3.status})`);
  check(start3.json && /already been attempted/i.test(String(start3.json.error || '')), 'error message mentions stations already attempted');

  /* -------------------------------------------------------------- */
  /* 9. Server-side expiry handling                                 */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('9. Server-side expiry handling');
  console.log('  Connecting to MongoDB to backdate deadlineAt...');
  await connectDB();

  const attempt2Id = start2.json.data.attempt.id;
  const past = new Date(Date.now() - 60 * 1000);
  await ExaminationAttempt.updateOne(
    { _id: new mongoose.Types.ObjectId(attempt2Id) },
    { $set: { deadlineAt: past } }
  );

  const expiredPatch = await api(`/api/attempts/${attempt2Id}`, {
    method: 'PATCH',
    body: { answers: { historyFindings: 'late save attempt' } },
  });
  check(expiredPatch.status === 409, `PATCH after expiry returns 409 (got ${expiredPatch.status})`);
  check(
    expiredPatch.json && expiredPatch.json.code === 'ATTEMPT_EXPIRED',
    'error code is ATTEMPT_EXPIRED'
  );

  const expiredSubmit = await api(`/api/attempts/${attempt2Id}/submit`, {
    method: 'POST',
    body: { answers: { historyFindings: 'submitted after the timer ran out' } },
  });
  check(expiredSubmit.status === 200, `submit after expiry returns 200 (got ${expiredSubmit.status})`);
  check(
    expiredSubmit.json.data.attempt.autoSubmitted === true,
    'autoSubmitted is true after deadline'
  );
  check(
    new Date(expiredSubmit.json.data.attempt.submittedAt).getTime() <= Date.now(),
    'submittedAt is not in the future'
  );

  /* -------------------------------------------------------------- */
  /* 10. Session listing                                            */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('10. Session listing');
  const listExams = await api(`/api/sessions/${SESSION_A}/examinations`);
  check(listExams.status === 200, `session examinations returns 200 (got ${listExams.status})`);
  check(
    listExams.json.data.examinations.some((e) => e.id === examinationId),
    'generated examination appears in session list'
  );

  const listAttempts = await api(`/api/sessions/${SESSION_A}/attempts`);
  check(listAttempts.status === 200, `session attempts returns 200 (got ${listAttempts.status})`);
  check(
    listAttempts.json.data.attempts.length >= 2,
    `at least 2 attempts listed (got ${listAttempts.json.data.attempts.length})`
  );

  /* -------------------------------------------------------------- */
  /* 11. Session mismatch rejected                                  */
  /* -------------------------------------------------------------- */

  console.log('');
  console.log('11. Session mismatch');
  const mismatch = await api(`/api/sessions/${SESSION_A}/attempts`, {
    session: SESSION_B,
  });
  check(mismatch.status === 403, `mismatched header returns 403 (got ${mismatch.status})`);
  check(
    mismatch.json && mismatch.json.code === 'SESSION_MISMATCH',
    'error code is SESSION_MISMATCH'
  );

  await closeDB();

  console.log('');
  console.log(`=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('Test crashed:', err.message);
  try {
    await closeDB();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});

