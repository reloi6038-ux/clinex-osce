'use strict';

require('dotenv').config();

const BASE = 'http://localhost:3000';
const SESSION_A = '99999999-9999-4999-8999-999999999999';
const SESSION_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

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
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Server did not respond. Start it with: npm run dev');
}

async function assessWithRetry(attemptId, maxAttempts = 6) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = await api(`/api/attempts/${attemptId}/assessment`, { method: 'POST' });
    if (res.status === 201 || res.status === 200) return res;
    if (res.status === 429 || res.status === 503 || res.status === 504) {
      console.log(`  Attempt ${i + 1}/${maxAttempts} returned ${res.status} — provider capacity. Waiting 15s...`);
      await new Promise((r) => setTimeout(r, 15000));
      continue;
    }
    return res;
  }
  return null;
}

function classifyLocal(pct) {
  if (pct >= 85) return 'distinction';
  if (pct >= 70) return 'merit';
  if (pct >= 50) return 'pass';
  if (pct >= 40) return 'borderline';
  return 'fail';
}

async function main() {
  await waitForServer();
  console.log('Server is up.\n');

  /* 1. Generate a station */
  console.log('1. Generate a station');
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
  const examinationId = gen.json.data && gen.json.data.examinationId;
  const stationId = gen.json.data && gen.json.data.stations && gen.json.data.stations[0] && gen.json.data.stations[0].id;
  check(Boolean(examinationId && stationId), 'examinationId + stationId present');
  if (!examinationId || !stationId) process.exit(1);

  /* 2. Start an attempt and verify it cannot be assessed while in-progress */
  console.log('\n2. Start attempt + in-progress guard');
  const start = await api(`/api/examinations/${examinationId}/attempts`, {
    method: 'POST',
    body: { stationId },
  });
  check(start.status === 201, `start returns 201 (got ${start.status})`);
  const attemptId = start.json.data.attempt.id;

  const earlyAssess = await api(`/api/attempts/${attemptId}/assessment`, { method: 'POST' });
  check(earlyAssess.status === 409, `in-progress attempt rejected with 409 (got ${earlyAssess.status})`);

  /* 3. Submit with a plausible answer */
  console.log('\n3. Submit answers');
  const submit = await api(`/api/attempts/${attemptId}/submit`, {
    method: 'POST',
    body: {
      answers: {
        historyFindings: 'The patient reports the symptoms described. I would explore onset, duration, character, severity, radiation, associated symptoms, exacerbating and relieving factors. Past medical history, drug history including prescribed, over-the-counter and herbal medications, allergies, family history, and social history including smoking, alcohol, occupation and living situation would be obtained. I would specifically screen for red flag symptoms.',
        examinationFindings: 'Full vital signs obtained. A focused clinical examination appropriate to the presentation would be performed, including relevant system examination and documentation of positive and negative findings.',
        differentialDiagnosis: 'Based on the history and examination, a range of differential diagnoses would be considered. The most likely diagnosis would be prioritised along with important serious conditions that must not be missed.',
        investigations: 'Initial bedside investigations including blood tests and imaging as appropriate. Targeted investigations to confirm or refute specific differentials. Additional tests based on findings.',
        management: 'Immediate management of any life-threatening features, then definitive management based on diagnosis. Appropriate follow-up, safety-netting advice, and referral to specialist services as indicated. Patient education about their condition.',
        freeText: 'Overall a structured approach to the station with a focus on safety and patient-centred care.',
      },
    },
  });
  check(submit.status === 200, `submit returns 200 (got ${submit.status})`);
  check(submit.json.data.attempt.status === 'submitted', 'status is submitted');

  /* 4. Trigger assessment */
  console.log('\n4. Trigger AI assessment');
  const assessRes = await assessWithRetry(attemptId);
  check(assessRes !== null, 'assessment call succeeded');
  if (!assessRes) {
    console.log('Aborting.');
    process.exit(1);
  }
  check(
    assessRes.status === 201,
    `first assessment returns 201 (got ${assessRes.status}) body=${assessRes.status !== 201 ? show(assessRes.json) : ''}`
  );

  const a = assessRes.json.data.assessment;
  check(Boolean(a && a.id), 'assessment id present');
  check(assessRes.json.data.cached === false, 'cached is false on first grade');
  console.log(`    Score: ${a.totalMarks}/${a.maxMarks} (${a.percentage}%, ${a.classification})`);
  console.log(`    Correct points: ${a.correctPoints.length} | Missed: ${a.missedPoints.length} | Incorrect: ${a.incorrectPoints.length}`);
  console.log(`    Recommendations: ${a.recommendedTopics.length} topics, ${a.recommendedStations.length} stations`);

  /* 5. Verify math */
  console.log('\n5. Verify score math');
  const sumAwarded = a.rubricScores.reduce((s, r) => s + r.awarded, 0);
  const sumMax = a.rubricScores.reduce((s, r) => s + r.max, 0);
  check(a.totalMarks === sumAwarded, `totalMarks equals sum of awarded (${a.totalMarks} === ${sumAwarded})`);
  check(a.maxMarks === sumMax, `maxMarks equals sum of max (${a.maxMarks} === ${sumMax})`);

  const expectedPct = a.maxMarks > 0 ? Math.round((a.totalMarks / a.maxMarks) * 100) : 0;
  check(a.percentage === expectedPct, `percentage computed correctly (${a.percentage} === ${expectedPct})`);
  check(
    a.classification === classifyLocal(a.percentage),
    `classification matches percentage (${a.classification} for ${a.percentage}%)`
  );
  check(
    a.rubricScores.every((r) => Number.isInteger(r.awarded) && r.awarded >= 0 && r.awarded <= r.max),
    'every awarded value is an integer in [0, max]'
  );

  /* 6. Verify structure */
  console.log('\n6. Verify assessment structure');
  check(Array.isArray(a.rubricScores) && a.rubricScores.length > 0, `rubricScores non-empty (${a.rubricScores.length})`);
  check(typeof a.clinicalReasoningFeedback === 'string' && a.clinicalReasoningFeedback.length > 0, 'clinicalReasoningFeedback present');
  check(typeof a.communicationFeedback === 'string' && a.communicationFeedback.length > 0, 'communicationFeedback present');
  check(typeof a.overallFeedback === 'string' && a.overallFeedback.length > 0, 'overallFeedback present');
  check(Array.isArray(a.areasForImprovement) && a.areasForImprovement.length > 0, 'areasForImprovement present');
  check(Array.isArray(a.recommendedStations) && a.recommendedStations.length > 0, 'recommendedStations present');
  check(Boolean(a.stationReview && a.stationReview.assessmentChecklist), 'stationReview includes answer key');

  /* 7. Idempotency */
  console.log('\n7. Idempotency');
  const again = await api(`/api/attempts/${attemptId}/assessment`, { method: 'POST' });
  check(again.status === 200, `second POST returns 200 (got ${again.status})`);
  check(again.json.data.cached === true, 'cached is true on second call');
  check(again.json.data.assessment.id === a.id, 'same assessment returned');

  /* 8. GET endpoint */
  console.log('\n8. GET assessment');
  const getRes = await api(`/api/attempts/${attemptId}/assessment`);
  check(getRes.status === 200, `GET returns 200 (got ${getRes.status})`);
  check(getRes.json.data.assessment.id === a.id, 'same assessment via GET');

  /* 9. Attempt view reflects status change */
  console.log('\n9. Attempt status updated');
  const attemptView = await api(`/api/attempts/${attemptId}`);
  check(attemptView.status === 200, `attempt view returns 200 (got ${attemptView.status})`);
  check(attemptView.json.data.attempt.status === 'assessed', `attempt status is assessed (got ${attemptView.json.data.attempt.status})`);
  check(attemptView.json.data.attempt.assessmentPending === false, 'assessmentPending is false');

  /* 10. Ownership */
  console.log('\n10. Ownership enforcement');
  const foreign = await api(`/api/attempts/${attemptId}/assessment`, { session: SESSION_B });
  check(foreign.status === 404, `other session gets 404 (got ${foreign.status})`);

  /* 11. Session assessments listing */
  console.log('\n11. Session assessments listing');
  const list = await api(`/api/sessions/${SESSION_A}/assessments`);
  check(list.status === 200, `session assessments returns 200 (got ${list.status})`);
  check(
    Array.isArray(list.json.data.assessments) && list.json.data.assessments.some((x) => x.id === a.id),
    'assessment appears in session list'
  );

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Test crashed:', err.message);
  console.error(err.stack);
  process.exit(1);
});


