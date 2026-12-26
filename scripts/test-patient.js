'use strict';

require('dotenv').config();

const BASE = 'http://localhost:3000';
const SESSION_A = '66666666-6666-4666-8666-666666666666';
const SESSION_B = '77777777-7777-4777-8777-777777777777';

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
  return JSON.stringify(json).slice(0, 300);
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
  const stationId = gen.json.data && gen.json.data.stations && gen.json.data.stations[0] && gen.json.data.stations[0].id;
  check(Boolean(stationId), 'stationId present');
  if (!stationId) {
    console.log('Aborting — no station.');
    process.exit(1);
  }

  /* 2. Start patient conversation (builds scenario via Gemini) */
  console.log('');
  console.log('2. Start patient conversation');
  const start = await api('/api/patients/sessions', {
    method: 'POST',
    body: { stationId },
  });
  check(start.status === 201 || start.status === 200, `start conversation returns 201/200 (got ${start.status}) body=${start.status !== 201 ? show(start.json) : ''}`);
  const conversationId = start.json.data && start.json.data.conversationId;
  check(Boolean(conversationId), 'conversationId present');
  check(Boolean(start.json.data && start.json.data.openingLine), 'opening line present');
  check(Array.isArray(start.json.data && start.json.data.messages) && start.json.data.messages.length === 1, 'one initial message');
  check(start.json.data && start.json.data.messages && start.json.data.messages[0] && start.json.data.messages[0].role === 'patient', 'first message is from patient');
  check(Boolean(start.json.data && start.json.data.persona && start.json.data.persona.name), 'persona name present');
  if (!conversationId) {
    console.log('Aborting — no conversation.');
    process.exit(1);
  }

  /* 3. Send first candidate message */
  console.log('');
  console.log('3. Send first candidate message');
  const msg1 = await api(`/api/patients/sessions/${conversationId}/messages`, {
    method: 'POST',
    body: { message: 'Hello, what brings you in today?' },
  });
  check(msg1.status === 200, `message returns 200 (got ${msg1.status}) body=${msg1.status !== 200 ? show(msg1.json) : ''}`);
  check(Boolean(msg1.json.data && msg1.json.data.patientReply && msg1.json.data.patientReply.content && msg1.json.data.patientReply.content.length > 0), 'patient replied');
  check(msg1.json.data && msg1.json.data.candidateMessage && msg1.json.data.candidateMessage.content === 'Hello, what brings you in today?', 'candidate message echoed');
  if (msg1.json.data && msg1.json.data.patientReply) {
    console.log(`    Patient replied: "${msg1.json.data.patientReply.content.slice(0, 100)}"`);
  }

  /* 4. Send second message */
  console.log('');
  console.log('4. Send second message');
  const msg2 = await api(`/api/patients/sessions/${conversationId}/messages`, {
    method: 'POST',
    body: { message: 'How long has this been going on?' },
  });
  check(msg2.status === 200, `second message returns 200 (got ${msg2.status})`);
  check(msg2.json.data && msg2.json.data.messageCount === 5, `messageCount is 5 (got ${msg2.json.data && msg2.json.data.messageCount})`);

  /* 5. Get conversation state */
  console.log('');
  console.log('5. Get conversation state');
  const getConv = await api(`/api/patients/sessions/${conversationId}`);
  check(getConv.status === 200, `get conversation returns 200 (got ${getConv.status})`);
  check(getConv.json.data && Array.isArray(getConv.json.data.messages) && getConv.json.data.messages.length === 5, 'five messages in conversation');
  check(getConv.json.data && getConv.json.data.status === 'active', 'status is active');

  /* 6. Ownership */
  console.log('');
  console.log('6. Ownership enforcement');
  const foreign = await api(`/api/patients/sessions/${conversationId}`, { session: SESSION_B });
  check(foreign.status === 404, `other session gets 404 (got ${foreign.status})`);

  /* 7. Resume same conversation */
  console.log('');
  console.log('7. Resume existing conversation');
  const resume = await api('/api/patients/sessions', {
    method: 'POST',
    body: { stationId },
  });
  check(resume.status === 200, `resume returns 200 (got ${resume.status})`);
  check(resume.json.data && resume.json.data.resumed === true, 'resumed is true');
  check(resume.json.data && resume.json.data.conversationId === conversationId, 'same conversation returned');

  /* 8. End conversation */
  console.log('');
  console.log('8. End conversation');
  const end = await api(`/api/patients/sessions/${conversationId}/end`, { method: 'POST' });
  check(end.status === 200, `end returns 200 (got ${end.status})`);
  check(end.json.data && end.json.data.status === 'completed', 'status is completed');
  check(end.json.data && end.json.data.endReason === 'user-ended', 'endReason is user-ended');

  /* 9. Message after end rejected */
  console.log('');
  console.log('9. Message after end rejected');
  const afterEnd = await api(`/api/patients/sessions/${conversationId}/messages`, {
    method: 'POST',
    body: { message: 'One more question?' },
  });
  check(afterEnd.status === 409, `message after end returns 409 (got ${afterEnd.status})`);

  console.log('');
  console.log(`=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Test crashed:', err.message);
  console.error(err.stack);
  process.exit(1);
});

