'use strict';

(function () {
  /* ============================================================
     Constants
     ============================================================ */

  const STATE_KEY = 'clinex_exam_v1';
  const HISTORY_KEY = 'clinex_history_v1';
  const TOTAL_TIME_WARNING = 0.25;
  const TOTAL_TIME_CRITICAL = 0.10;
  const TIME_UP_DELAY_MS = 2000;
  const AI_TIMEOUT_MS = 35000;
  const ASSESS_TIMEOUT_MS = 45000;
  const ASSESS_MAX_RETRIES = 3;

  /* ============================================================
     Mock station library (fallback when AI is unavailable)
     ============================================================ */

  const MOCK_STATIONS = {
    'General Medicine': [
      {
        id: 'gm-chest-pain',
        title: 'Chest Pain Assessment',
        difficulty: 'Moderate',
        scenario:
          'Mr. James Okafor, a 58-year-old businessman, presents to the emergency department with a 2-hour history of central chest pain. The pain started while climbing stairs and is described as "crushing" and radiating to his left arm. He is diaphoretic and appears anxious.',
        patient: {
          Name: 'James Okafor', Age: 58, Sex: 'Male', Occupation: 'Businessman',
          'Presenting Complaint': 'Central chest pain, 2 hours'
        },
        vitals: {
          'Blood Pressure': '148/92 mmHg', 'Heart Rate': '96 bpm, regular',
          'Respiratory Rate': '22 /min', 'Oxygen Saturation': '94% on room air',
          Temperature: '36.8 °C', 'Pain Score': '8/10'
        },
        tasks: [
          'Take a focused history from the patient',
          'Identify key risk factors and red flags',
          'Formulate a differential diagnosis',
          'Outline your initial management plan',
          'Communicate your findings to the examiner'
        ]
      }
    ],
    Cardiology: [
      {
        id: 'cardio-palpitations',
        title: 'Palpitations — History Taking',
        difficulty: 'Moderate',
        scenario:
          'Miss Grace Eze, a 27-year-old accountant, attends her GP with a 3-week history of intermittent palpitations. She describes sudden-onset "racing heart" lasting minutes, sometimes associated with light-headedness.',
        patient: {
          Name: 'Grace Eze', Age: 27, Sex: 'Female', Occupation: 'Accountant',
          'Presenting Complaint': 'Intermittent palpitations, 3 weeks'
        },
        vitals: {
          'Blood Pressure': '118/74 mmHg', 'Heart Rate': '78 bpm, regular',
          'Respiratory Rate': '14 /min', 'Oxygen Saturation': '99% on room air',
          Temperature: '36.6 °C'
        },
        tasks: [
          'Take a thorough history of the palpitations',
          'Explore potential triggers and associated symptoms',
          'Identify red flag features requiring urgent referral',
          'Explain your differential to the examiner'
        ]
      }
    ]
  };

  function templateStation(specialty, index) {
    const age = 30 + (index * 11) % 45;
    const sexes = ['Female', 'Male'];
    return {
      id: `tpl-${specialty.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${index}`,
      title: `${specialty} Clinical Assessment`,
      difficulty: 'Moderate',
      scenario:
        `You are asked to assess a patient referred to ${specialty} services. ` +
        `The referral note indicates a several-week history of symptoms that warrant ` +
        `formal evaluation. Take a focused history, perform the relevant clinical ` +
        `examination, and outline your initial management plan.`,
      patient: {
        Name: `Patient ${index + 1}`, Age: age, Sex: sexes[index % 2],
        'Presenting Complaint': `${specialty} referral`
      },
      vitals: {
        'Blood Pressure': '126/78 mmHg', 'Heart Rate': '78 bpm, regular',
        'Respiratory Rate': '16 /min', 'Oxygen Saturation': '98% on room air',
        Temperature: '36.7 °C'
      },
      tasks: [
        'Take a focused history',
        'Perform the relevant clinical examination',
        'Formulate a differential diagnosis',
        'Outline your management plan'
      ]
    };
  }

  /* ============================================================
     Station generation — AI with graceful fallback
     ============================================================ */

  function generateMockStations(specialty, count) {
    const pool = MOCK_STATIONS[specialty] || [];
    const stations = [];
    for (let i = 0; i < count; i++) {
      if (pool.length && i < pool.length) {
        stations.push({ ...pool[i], _uid: `${pool[i].id}-${i}` });
      } else {
        const tpl = templateStation(specialty, i);
        stations.push({ ...tpl, _uid: tpl.id });
      }
    }
    return stations;
  }

  async function generateStationsFromAPI(specialty, count, difficulty) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    try {
      const response = await fetch('/api/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ specialty, count, difficulty: difficulty || 'Moderate' }),
        signal: controller.signal
      });
      if (!response.ok) {
        let detail = '';
        try {
          const errBody = await response.json();
          detail = errBody && errBody.message ? `: ${errBody.message}` : '';
        } catch (_) { /* ignore */ }
        throw new Error(`API responded with HTTP ${response.status}${detail}`);
      }
      const body = await response.json();
      if (!body || body.success !== true || !Array.isArray(body.data) || body.data.length === 0) {
        throw new Error('API returned an unexpected response shape.');
      }
      return body.data.map((station, i) => ({
        ...station,
        _uid: station.id || `api-${specialty}-${i}-${Date.now().toString(36)}`
      }));
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function generateStations(specialty, count, difficulty) {
    try {
      const stations = await generateStationsFromAPI(specialty, count, difficulty);
      console.info(`[Exam] AI generated ${stations.length} station(s) for "${specialty}".`);
      return { stations, source: 'ai' };
    } catch (err) {
      const message = err.name === 'AbortError'
        ? `AI generation timed out after ${AI_TIMEOUT_MS / 1000}s`
        : err.message;
      console.warn(`[Exam] AI generation failed — using mock stations. Reason: ${message}`);
      return { stations: generateMockStations(specialty, count), source: 'mock' };
    }
  }

  /* ============================================================
     Assessment — Phase 7
     ============================================================ */

  function slugify(str) {
    return String(str || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function computeGrade(score) {
    if (score >= 85) return 'Excellent';
    if (score >= 70) return 'Proficient';
    if (score >= 55) return 'Developing';
    if (score >= 40) return 'Needs Improvement';
    return 'Unsatisfactory';
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function callAssessment(specialty, station, answer, attempt = 0) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), ASSESS_TIMEOUT_MS);

    try {
      const body = {
        specialty,
        station: {
          title: station.title,
          difficulty: station.difficulty,
          scenario: station.scenario,
          patient: station.patient,
          vitals: station.vitals,
          tasks: station.tasks
        },
        answer
      };

      const response = await fetch('/api/exams/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.status === 429 && attempt < ASSESS_MAX_RETRIES) {
        await sleep((attempt + 1) * 3000);
        return callAssessment(specialty, station, answer, attempt + 1);
      }

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.message || `HTTP ${response.status}`);
      }

      const result = await response.json();
      if (!result.success || !result.data) {
        throw new Error(result.message || 'Unexpected response shape.');
      }
      return result.data;
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt < ASSESS_MAX_RETRIES && /429|rate/i.test(err.message || '')) {
        await sleep((attempt + 1) * 3000);
        return callAssessment(specialty, station, answer, attempt + 1);
      }
      throw err;
    }
  }

  /* ============================================================
     State management
     ============================================================ */

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      console.warn('[Exam] Could not load saved state:', err.message);
      return null;
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      scheduleSync(); // Phase 15 — best-effort backend sync
      return true;
    } catch (err) {
      console.warn('[Exam] Could not save state:', err.message);
      return false;
    }
  }

  function clearState() {
    try {
      localStorage.removeItem(STATE_KEY);
    } catch (err) {
      console.warn('[Exam] Could not clear state:', err.message);
    }
  }

  /* ============================================================
     DOM references
     ============================================================ */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const DOM = {
    screens: {
      setup: $('#setupScreen'),
      running: $('#runningScreen'),
      results: $('#resultsScreen'),
      skeleton: $('#skeletonScreen')
    },
    examMeta: $('#examMeta'),
    examMetaSpecialty: $('#examMetaSpecialty'),
    examMetaStation: $('#examMetaStation'),
    exitBtn: $('#exitBtn'),

    timerBar: $('#timerBar'),
    timerDisplay: $('#timerDisplay'),
    timerProgress: $('#timerProgress'),
    pauseBtn: $('#pauseBtn'),
    pauseLabel: $('#pauseLabel'),

    setupForm: $('#setupForm'),
    specialtySelect: $('#specialtySelect'),
    stationCountInput: $('#stationCountInput'),
    durationSelect: $('#durationSelect'),
    difficultySelect: $('#difficultySelect'),
    summaryTotal: $('#summaryTotal'),
    startBtn: $('#startBtn'),

    stationNumber: $('#stationNumber'),
    stationTitle: $('#stationTitle'),
    stationDifficulty: $('#stationDifficulty'),
    stationScenario: $('#stationScenario'),
    patientInfo: $('#patientInfo'),
    vitalsInfo: $('#vitalsInfo'),
    taskList: $('#taskList'),
    answerText: $('#answerText'),
    autosaveIndicator: $('#autosaveIndicator'),
    prevStationBtn: $('#prevStationBtn'),
    nextStationBtn: $('#nextStationBtn'),
    nextLabel: $('#nextLabel'),

    resultsSubtitle: $('#resultsSubtitle'),
    gradingStatus: $('#gradingStatus'),
    statTotalTime: $('#statTotalTime'),
    statStations: $('#statStations'),
    statSpecialty: $('#statSpecialty'),
    statOverallScore: $('#statOverallScore'),
    statOverallGrade: $('#statOverallGrade'),
    reviewList: $('#reviewList'),
    retakeBtn: $('#retakeBtn'),

    exitModal: $('#exitModal'),
    confirmExitBtn: $('#confirmExitBtn'),
    abandonBtn: $('#abandonBtn'),

    timeUpModal: $('#timeUpModal'),
    timeUpText: $('#timeUpText'),

    finishModal: $('#finishModal'),
    finishModalText: $('#finishModalText'),
    confirmFinishBtn: $('#confirmFinishBtn'),

    resumeModal: $('#resumeModal'),
    resumeModalText: $('#resumeModalText'),
    resumeContinueBtn: $('#resumeContinueBtn'),
    resumeDiscardBtn: $('#resumeDiscardBtn')
  };

  // Compact timer refs — runtime fallback in case the DOM literal is missing them
  if (DOM && !DOM.timerCompactTime) {
    DOM.timerCompactTime = document.getElementById('timerCompactTime');
  }
  if (DOM && !DOM.timerCompactStation) {
    DOM.timerCompactStation = document.getElementById('timerCompactStation');
  }


  /* ============================================================
     Runtime state
     ============================================================ */

  let state = null;
  let timerHandle = null;
  let lastTickAt = null;
  let autosaveHandle = null;
  let timeUpTimeoutHandle = null;
  let isGenerating = false;
  let specialtiesByName = null;

  /* ============================================================
     Screen management
     ============================================================ */

  function showScreen(name) {
    Object.entries(DOM.screens).forEach(([key, el]) => {
      if (el) el.classList.toggle('hidden', key !== name);
    });
    const isRunning = name === 'running';
    if (DOM.timerBar) DOM.timerBar.hidden = !isRunning;
    if (DOM.examMeta) DOM.examMeta.hidden = !isRunning;
    if (DOM.exitBtn) DOM.exitBtn.hidden = !isRunning;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ============================================================
     Modal helpers
     ============================================================ */

  function openModal(modalEl) { if (modalEl) modalEl.hidden = false; }
  function closeModal(modalEl) { if (modalEl) modalEl.hidden = true; }

  function bindModalDismissals() {
    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-modal-close]');
      if (!target) return;
      const modalId = target.getAttribute('data-modal-close');
      const modalEl = document.getElementById(modalId);
      if (modalEl) closeModal(modalEl);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      ['exitModal', 'finishModal'].forEach((id) => {
        const modalEl = document.getElementById(id);
        if (modalEl && !modalEl.hidden) closeModal(modalEl);
      });
    });
  }

  /* ============================================================
     Setup form
     ============================================================ */

  function updateSummary() {
    const count = parseInt(DOM.stationCountInput.value, 10) || 1;
    const duration = parseInt(DOM.durationSelect.value, 10) || 10;
    DOM.summaryTotal.textContent = `${count * duration} minutes`;
  }

  function setGenerating(isLoading, message) {
    isGenerating = isLoading;
    if (!DOM.startBtn) return;
    const label = DOM.startBtn.querySelector('span');
    DOM.startBtn.disabled = isLoading;
    if (label) {
      label.textContent = isLoading
        ? (message || 'Generating stations…')
        : 'Begin Examination';
    }
  }

  function bindSetupForm() {
    $$('.stepper-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.target);
        if (!target) return;
        const step = parseInt(btn.dataset.step, 10);
        const min = parseInt(target.min, 10) || 1;
        const max = parseInt(target.max, 10) || 10;
        const current = parseInt(target.value, 10) || 1;
        target.value = Math.max(min, Math.min(max, current + step));
        updateSummary();
      });
    });

    DOM.stationCountInput.addEventListener('input', () => {
      let val = parseInt(DOM.stationCountInput.value, 10);
      if (Number.isNaN(val)) val = 1;
      val = Math.max(1, Math.min(10, val));
      DOM.stationCountInput.value = val;
      updateSummary();
    });

    DOM.durationSelect.addEventListener('change', updateSummary);

    DOM.setupForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleStartExam();
    });

    updateSummary();
  }

  /* ============================================================
     Exam start — AI generation
     ============================================================ */

  function showSkeleton(message) {
    isGenerating = true;
    const textEl = document.getElementById('skeletonStatusText');
    if (textEl && message) textEl.textContent = message;
    showScreen('skeleton');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  async function handleStartExam() {
    if (isGenerating) return;

    const specialty = DOM.specialtySelect.value;
    if (!specialty) {
      DOM.specialtySelect.focus();
      return;
    }

    const count = Math.max(1, Math.min(10, parseInt(DOM.stationCountInput.value, 10) || 3));
    const durationMin = parseInt(DOM.durationSelect.value, 10) || 10;
    const difficulty = DOM.difficultySelect ? DOM.difficultySelect.value : 'Moderate';

    // Phase 14.7 — show the full skeleton layout (also sets isGenerating = true)
    showSkeleton(`Generating ${count} ${specialty} station${count === 1 ? '' : 's'}…`);

    const startedAt = Date.now();
    let result;
    try {
      result = await generateStations(specialty, count, difficulty);
    } catch (err) {
      console.error('[Exam] Unexpected error during generation:', err);
      result = { stations: generateMockStations(specialty, count), source: 'mock' };
    }

    // Minimum skeleton time — prevents a flash when generation completes instantly
    const elapsed = Date.now() - startedAt;
    const MIN_SKELETON_MS = 600;
    if (elapsed < MIN_SKELETON_MS) {
      await new Promise((r) => setTimeout(r, MIN_SKELETON_MS - elapsed));
    }

    isGenerating = false;

    const { stations, source } = result;
    if (!stations || !stations.length) {
      console.error('[Exam] No stations available — returning to setup.');
      showScreen('setup');
      return;
    }

    const now = Date.now();
    state = {
      status: 'running',
      specialty,
      difficulty,
      durationMs: durationMin * 60 * 1000,
      stations,
      currentIndex: 0,
      answers: {},
      chats: {},
      startedAt: now,
      completedAt: null,
      totalActiveMs: 0,
      stationEndsAt: now + durationMin * 60 * 1000,
      pausedAt: null,
      timeUpForCurrent: false,
      generatedBy: source
    };
    saveState(state);

    saveAttemptToBackend(state, getSessionId()).catch(() => {});

    showScreen('running');
    renderStation();
    startTimer();
  }

  /* ============================================================
     Station rendering
     ============================================================ */

  function renderStation() {
    if (!state) return;
    const station = state.stations[state.currentIndex];
    if (!station) return;

    DOM.examMetaSpecialty.textContent = state.specialty;
    DOM.examMetaStation.textContent = `Station ${state.currentIndex + 1} of ${state.stations.length}`;
    if (DOM.timerCompactStation) DOM.timerCompactStation.textContent = `Station ${state.currentIndex + 1} of ${state.stations.length}`;

    DOM.stationNumber.textContent = `Station ${state.currentIndex + 1} of ${state.stations.length}`;
    DOM.stationTitle.textContent = station.title;
    DOM.stationDifficulty.textContent = station.difficulty || 'Moderate';
    DOM.stationScenario.textContent = station.scenario;

    DOM.patientInfo.innerHTML = '';
    Object.entries(station.patient || {}).forEach(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = String(v);
      DOM.patientInfo.appendChild(dt);
      DOM.patientInfo.appendChild(dd);
    });

    DOM.vitalsInfo.innerHTML = '';
    Object.entries(station.vitals || {}).forEach(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = String(v);
      DOM.vitalsInfo.appendChild(dt);
      DOM.vitalsInfo.appendChild(dd);
    });

    DOM.taskList.innerHTML = '';
    (station.tasks || []).forEach((task) => {
      const li = document.createElement('li');
      li.textContent = task;
      DOM.taskList.appendChild(li);
    });

    DOM.answerText.value = state.answers[station._uid] || '';
    setAutosaveStatus('saved');

    DOM.prevStationBtn.disabled = state.currentIndex === 0;
    const isLast = state.currentIndex === state.stations.length - 1;
    DOM.nextLabel.textContent = isLast ? 'Finish Exam' : 'Next Station';

    // Phase 6: chat panel + restore chat history for this station
    ensureChatPanel();
    renderChatMessages(getChatForStation(station._uid), station);
  }

  /* ============================================================
     Autosave
     ============================================================ */

  function setAutosaveStatus(status) {
    if (!DOM.autosaveIndicator) return;
    const text = DOM.autosaveIndicator.querySelector('.autosave-text');
    if (status === 'saving') {
      DOM.autosaveIndicator.classList.add('is-saving');
      if (text) text.textContent = 'Saving…';
    } else {
      DOM.autosaveIndicator.classList.remove('is-saving');
      if (text) text.textContent = 'All changes saved';
    }
  }

  function bindAnswerInput() {
    DOM.answerText.addEventListener('input', () => {
      if (!state) return;
      const station = state.stations[state.currentIndex];
      if (!station) return;
      state.answers[station._uid] = DOM.answerText.value;
      setAutosaveStatus('saving');
      if (autosaveHandle) clearTimeout(autosaveHandle);
      autosaveHandle = setTimeout(() => {
        saveState(state);
        setAutosaveStatus('saved');
      renderStationProgress(); // Phase 14.14 — reflect answered state
    
      }, 500);
    });
  }

  /* ============================================================
     Timer
     ============================================================ */

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function getRemainingMs() {
    if (!state) return 0;
    if (state.pausedAt) return Math.max(0, state.stationEndsAt - state.pausedAt);
    return Math.max(0, state.stationEndsAt - Date.now());
  }

  function updateTimerDisplay() {
    if (!state) return;
    const remaining = getRemainingMs();
    const total = state.durationMs;
    const pct = Math.max(0, Math.min(1, remaining / total));

    const __timeStr = formatTime(remaining);
    DOM.timerDisplay.textContent = __timeStr;
    if (DOM.timerCompactTime) DOM.timerCompactTime.textContent = __timeStr;
    DOM.timerProgress.style.width = `${pct * 100}%`;

    DOM.timerBar.classList.remove('is-warning', 'is-critical', 'is-paused');
    if (state.pausedAt) DOM.timerBar.classList.add('is-paused');
    else if (pct <= TOTAL_TIME_CRITICAL) DOM.timerBar.classList.add('is-critical');
    else if (pct <= TOTAL_TIME_WARNING) DOM.timerBar.classList.add('is-warning');

    if (state.status === 'running') {
      const station = state.currentIndex + 1;
      const label = state.pausedAt ? 'PAUSED' : formatTime(remaining);
      document.title = `${label} · Station ${station}/${state.stations.length} — ClinEx OSCE`;
    }
  }

  function tick() {
    if (!state || state.status !== 'running') return;
    const now = Date.now();
    if (lastTickAt && !state.pausedAt) state.totalActiveMs += now - lastTickAt;
    lastTickAt = now;

    updateTimerDisplay();

    if (!state.pausedAt && getRemainingMs() <= 0) {
      handleTimeUp();
      return;
    }
  }

  function startTimer() {
    if (timerHandle) return;
    lastTickAt = Date.now();
    timerHandle = setInterval(tick, 100);
    updateTimerDisplay();
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  /* ============================================================
     Pause / resume
     ============================================================ */

  function pauseTimer() {
    if (!state || state.pausedAt) return;
    state.pausedAt = Date.now();
    stopTimer();
    updateTimerDisplay();
    DOM.pauseLabel.textContent = 'Resume';
    DOM.pauseBtn.classList.add('is-paused');
    DOM.pauseBtn.setAttribute('aria-label', 'Resume timer');
    saveState(state);
  }

  function resumeTimer() {
    if (!state || !state.pausedAt) return;
    const pausedFor = Date.now() - state.pausedAt;
    state.stationEndsAt += pausedFor;
    state.pausedAt = null;
    DOM.pauseLabel.textContent = 'Pause';
    DOM.pauseBtn.classList.remove('is-paused');
    DOM.pauseBtn.setAttribute('aria-label', 'Pause timer');
    startTimer();
    saveState(state);
  }

  function togglePause() {
    if (!state) return;
    if (state.pausedAt) resumeTimer();
    else pauseTimer();
  }

  function bindPauseButton() {
    DOM.pauseBtn.addEventListener('click', togglePause);
  }

  /* ============================================================
     Navigation
     ============================================================ */

  function bindNavigation() {
    DOM.prevStationBtn.addEventListener('click', goToPreviousStation);
    DOM.nextStationBtn.addEventListener('click', handleNextClick);
  }

  function goToPreviousStation() {
    if (!state || state.currentIndex === 0) return;
    saveState(state);
    state.currentIndex -= 1;
    resetStationTimer();
    saveState(state);
    renderStation();
    updateTimerDisplay();
  }

  function handleNextClick() {
    if (!state) return;
    const isLast = state.currentIndex === state.stations.length - 1;
    const remaining = getRemainingMs();
    if (isLast && remaining > 0) {
      openFinishModal(remaining);
      return;
    }
    advanceToNextStation();
  }

  function openFinishModal(remainingMs) {
    DOM.finishModalText.textContent =
      `You still have ${formatTime(remainingMs)} remaining on this station. ` +
      `You will not be able to return to it once you finish.`;
    openModal(DOM.finishModal);
  }

  function advanceToNextStation() {
    if (!state) return;
    const isLast = state.currentIndex === state.stations.length - 1;
    if (isLast) { completeExam(); return; }
    saveState(state);
    state.currentIndex += 1;
    resetStationTimer();
    saveState(state);
    renderStation();
    updateTimerDisplay();
  }

  function resetStationTimer() {
    state.stationEndsAt = Date.now() + state.durationMs;
    state.pausedAt = null;
    state.timeUpForCurrent = false;
    DOM.pauseLabel.textContent = 'Pause';
    DOM.pauseBtn.classList.remove('is-paused');
  }

  /* ============================================================
     Time up
     ============================================================ */

  function handleTimeUp() {
    if (!state || state.timeUpForCurrent) return;
    state.timeUpForCurrent = true;
    const isLast = state.currentIndex === state.stations.length - 1;
    DOM.timeUpText.textContent = isLast
      ? 'Time is up. Finishing your examination…'
      : 'Time is up. Moving to the next station…';
    openModal(DOM.timeUpModal);
    stopTimer();
    timeUpTimeoutHandle = setTimeout(() => {
      timeUpTimeoutHandle = null;
      closeModal(DOM.timeUpModal);
      if (isLast) completeExam();
      else {
        advanceToNextStation();
        startTimer();
      }
    }, TIME_UP_DELAY_MS);
  }

  function bindFinishModal() {
    DOM.confirmFinishBtn.addEventListener('click', () => {
      closeModal(DOM.finishModal);
      completeExam();
    });
  }

  /* ============================================================
     History archiving (Phase 12 + Phase 7 score updates)
     ============================================================ */

  function archiveExamToHistory() {
    if (!state) return;
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const history = raw ? JSON.parse(raw) : [];

      const entry = {
        id: 'ex-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        serverAttemptId: state.serverAttemptId || null,
        specialty: state.specialty,
        difficulty: state.difficulty || 'Moderate',
        generatedBy: state.generatedBy || 'unknown',
        completedAt: state.completedAt || Date.now(),
        durationMs: state.totalActiveMs || 0,
        stationCount: state.stations.length,
        stations: state.stations.map((s) => ({
          uid: s._uid,
          title: s.title,
          difficulty: s.difficulty || 'Moderate',
          answer: state.answers[s._uid] || ''
        }))
      };

      history.unshift(entry);
      if (history.length > 50) history.length = 50;

      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (err) {
      console.warn('[Exam] Failed to archive to history:', err.message);
    }
  }

  function updateHistoryWithScores(exam, taskResults) {
    if (!exam || !taskResults) return;
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return;
      const history = JSON.parse(raw);

      const entry = history.find(
        (e) => Math.abs(e.completedAt - exam.completedAt) < 5000
      );
      if (!entry) return;

      entry.assessments = entry.assessments || {};
      taskResults.forEach((r) => {
        entry.assessments[r.uid] = {
          status: r.status,
          score: r.assessment ? r.assessment.score : null,
          grade: r.assessment ? r.assessment.grade : null
        };
      });

      const assessed = taskResults.filter((r) => r.status === 'ok' && r.assessment);
      if (assessed.length) {
        entry.overallScore = Math.round(
          assessed.reduce((sum, r) => sum + r.assessment.score, 0) / assessed.length
        );
        entry.overallGrade = computeGrade(entry.overallScore);
      }

      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (err) {
      console.warn('[Exam] Failed to update history with scores:', err.message);
    }
  }

  /* ============================================================
     Complete exam + kick off assessment
     ============================================================ */

  function completeExam() {
    if (!state) return;
    stopTimer();
    if (timeUpTimeoutHandle) {
      clearTimeout(timeUpTimeoutHandle);
      timeUpTimeoutHandle = null;
    }
    closeModal(DOM.timeUpModal);
    closeModal(DOM.finishModal);

    state.status = 'completed';
    state.completedAt = Date.now();

    archiveExamToHistory();
    completeAttemptOnBackend(state).catch(() => {});

    const completedExam = state;
    renderResults(completedExam);
    showScreen('results');
    document.title = 'Examination Complete — ClinEx OSCE';

    clearState();

    startAssessment(completedExam);
  }

  /* ============================================================
     Results rendering
     ============================================================ */

  function renderResults(exam) {
    if (!exam) return;
    const stationCount = exam.stations.length;
    const activeMs = exam.totalActiveMs || 0;

    DOM.statTotalTime.textContent = formatTime(activeMs);
    DOM.statStations.textContent = String(stationCount);
    DOM.statSpecialty.textContent = exam.specialty;
    if (DOM.statOverallScore) DOM.statOverallScore.textContent = '—';
    if (DOM.statOverallGrade) DOM.statOverallGrade.textContent = 'Overall score';

    DOM.resultsSubtitle.textContent =
      `You completed ${stationCount} station${stationCount === 1 ? '' : 's'} in ` +
      `${formatTime(activeMs)} of active time.`;

    // Build grading strip — one chip per station in pending state
    const strip = document.getElementById('gradingStrip');
    if (strip) {
      strip.innerHTML = '';
      exam.stations.forEach((station, i) => {
        const chip = document.createElement('li');
        chip.className = 'grading-chip is-pending';
        chip.dataset.uid = station._uid;
        chip.setAttribute('role', 'listitem');
        chip.innerHTML =
          `<span class="grading-chip-num">${i + 1}</span>` +
          `<span class="grading-chip-label">${escapeHtml(station.title || 'Station')}</span>` +
          '<span class="grading-chip-status"><span class="grading-chip-dot"></span></span>';
        strip.appendChild(chip);
      });
      strip.hidden = false;
    }
    DOM.reviewList.innerHTML = '';
    exam.stations.forEach((station, i) => {
      const answer = (exam.answers[station._uid] || '').trim();

      const item = document.createElement('details');
      item.className = 'review-item';
      item.dataset.uid = station._uid;

      const summary = document.createElement('summary');
      const summaryMain = document.createElement('span');
      summaryMain.className = 'review-summary-main';

      const titleEl = document.createElement('span');
      titleEl.className = 'review-station-title';
      titleEl.textContent = `Station ${i + 1} · ${station.title}`;

      const scoreBadge = document.createElement('span');
      scoreBadge.className = 'review-score-badge is-pending';
      scoreBadge.dataset.uid = station._uid;
      scoreBadge.textContent = '·';

      summaryMain.appendChild(titleEl);
      summaryMain.appendChild(scoreBadge);
      summary.appendChild(summaryMain);
      item.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'review-item-body';

      const meta = document.createElement('div');
      meta.className = 'review-meta';
      meta.innerHTML =
        `<span><strong>Difficulty:</strong> ${escapeHtml(station.difficulty || 'Moderate')}</span>` +
        `<span><strong>Your notes:</strong> ${
          answer ? `${answer.split(/\s+/).filter(Boolean).length} words` : 'none'
        }</span>`;
      body.appendChild(meta);

      const feedback = document.createElement('div');
      feedback.className = 'station-feedback';
      feedback.dataset.uid = station._uid;
      feedback.innerHTML = '<div class="feedback-loading">Grading station…</div>';
      body.appendChild(feedback);

      const answerLabel = document.createElement('h4');
      answerLabel.className = 'review-answer-label';
      answerLabel.textContent = 'Your notes';
      body.appendChild(answerLabel);

      const answerEl = document.createElement('div');
      answerEl.className = 'review-answer' + (answer ? '' : ' is-empty');
      answerEl.textContent = answer || 'You did not write any notes for this station.';
      body.appendChild(answerEl);

      item.appendChild(body);
      DOM.reviewList.appendChild(item);
    });
  }

  /* ============================================================
     Assessment UI updates
     ============================================================ */

  function updateGradingStatus(message, state = 'pending') {
    if (!DOM.gradingStatus) return;
    DOM.gradingStatus.textContent = message;
    DOM.gradingStatus.dataset.state = state;
  }

  function updateStationScoreBadge(uid, status, assessment) {
    const badge = document.querySelector(`.review-score-badge[data-uid="${uid}"]`);
    if (!badge) return;

    badge.className = 'review-score-badge';
    badge.textContent = '';

    if (status === 'pending') {
      badge.classList.add('is-pending');
      badge.textContent = '·';
    } else if (status === 'grading') {
      badge.classList.add('is-grading');
      // spinner is drawn via CSS ::before — no text needed
    } else if (status === 'skipped') {
      badge.classList.add('is-skipped');
      badge.textContent = '—';
    } else if (status === 'error') {
      badge.classList.add('is-error');
      badge.textContent = '!';
    } else if (status === 'ok' && assessment) {
      badge.textContent = `${assessment.score}%`;
      badge.classList.add(`grade-${slugify(assessment.grade)}`);
    } else if (assessment) {
      // Backward-compatible path — treat second arg as assessment
      badge.textContent = `${assessment.score}%`;
      badge.classList.add(`grade-${slugify(assessment.grade)}`);
    } else {
      badge.classList.add('is-skipped');
      badge.textContent = '—';
    }
}

function updateGradingChip(uid, status, assessment) {
    const chip = document.querySelector(`.grading-chip[data-uid="${uid}"]`);
    if (!chip) return;

    chip.classList.remove('is-pending', 'is-grading', 'is-done', 'is-skipped', 'is-error');
    const statusEl = chip.querySelector('.grading-chip-status');
    if (!statusEl) return;

    if (status === 'pending') {
      chip.classList.add('is-pending');
      statusEl.innerHTML = '<span class="grading-chip-dot"></span>';
    } else if (status === 'grading') {
      chip.classList.add('is-grading');
      statusEl.innerHTML = '<span class="grading-chip-spinner"></span>';
    } else if (status === 'skipped') {
      chip.classList.add('is-skipped');
      statusEl.textContent = '—';
    } else if (status === 'error') {
      chip.classList.add('is-error');
      statusEl.textContent = '!';
    } else if ((status === 'ok' || !status) && assessment) {
      chip.classList.add('is-done');
      statusEl.innerHTML =
        '<span class="grading-chip-check">✓</span>' +
        '<span class="grading-chip-score">' + assessment.score + '%</span>';
    }
}

  function updateStationFeedback(uid, result) {
    const container = document.querySelector(`.station-feedback[data-uid="${uid}"]`);
    if (!container) return;

    if (result.status === 'skipped') {
      container.innerHTML =
        '<div class="feedback-empty">No answer was submitted for this station, so it could not be graded.</div>';
      return;
    }

    if (result.status === 'error') {
      container.innerHTML =
        `<div class="feedback-error">Grading failed: ${escapeHtml(result.error || 'Unknown error')}</div>`;
      return;
    }

    const a = result.assessment;
    if (!a) return;

    const gradeClass = slugify(a.grade);

    const taskHtml = (a.taskResults || []).map((t) => `
      <li class="task-result status-${escapeHtml(t.status)}">
        <div class="task-result-header">
          <span class="task-result-title">${escapeHtml(t.task)}</span>
          <span class="task-result-score">${t.score}</span>
        </div>
        <p class="task-result-comment">${escapeHtml(t.comment)}</p>
      </li>
    `).join('');

    const strengthsHtml = (a.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
    const missedHtml = (a.missedPoints || []).map((m) => `<li>${escapeHtml(m)}</li>`).join('');
    const recsHtml = (a.recommendations || []).map((r) => `<li>${escapeHtml(r)}</li>`).join('');

    container.innerHTML = `
      <div class="feedback-header">
        <span class="feedback-grade grade-${gradeClass}">${escapeHtml(a.grade)}</span>
        <span class="feedback-score">${a.score}%</span>
      </div>
      ${a.summary ? `<div class="feedback-summary"><p>${escapeHtml(a.summary)}</p></div>` : ''}
      ${taskHtml ? `<div class="feedback-section"><h4>Task Assessment</h4><ul class="task-results">${taskHtml}</ul></div>` : ''}
      ${(strengthsHtml || missedHtml || recsHtml) ? `
        <div class="feedback-columns">
          ${strengthsHtml ? `<div class="feedback-section"><h4>Strengths</h4><ul>${strengthsHtml}</ul></div>` : ''}
          ${missedHtml ? `<div class="feedback-section"><h4>Missed Points</h4><ul>${missedHtml}</ul></div>` : ''}
          ${recsHtml ? `<div class="feedback-section"><h4>Recommendations</h4><ul>${recsHtml}</ul></div>` : ''}
        </div>
      ` : ''}
    `;
  }

  function updateOverallScore(score, grade) {
    if (DOM.statOverallScore) DOM.statOverallScore.textContent = `${score}%`;
    if (DOM.statOverallGrade) DOM.statOverallGrade.textContent = grade;
  }

  /* ============================================================
     Assessment orchestrator
     ============================================================ */

  async function startAssessment(exam) {
    if (!exam || !exam.stations) return;

    const results = exam.stations.map((s) => ({
      uid: s._uid,
      status: 'pending',
      assessment: null
    }));

    let completed = 0;
    const total = exam.stations.length;
    updateGradingStatus(`Grading ${total} station${total === 1 ? '' : 's'}…`);

    const promises = exam.stations.map(async (station, idx) => {
      const answer = exam.answers[station._uid] || '';

      if (!answer.trim()) {
        results[idx] = { uid: station._uid, status: 'skipped', assessment: null };
        updateStationFeedback(station._uid, results[idx]);
        updateStationScoreBadge(station._uid, 'skipped', null);
        updateGradingChip(station._uid, 'skipped', null);
        completed += 1;
        updateGradingStatus(`Graded ${completed} of ${total} station${total === 1 ? '' : 's'}…`);
        updateHistoryWithScores(exam, results);
        return;
      }

      // Mark this station as actively grading (per-station indicator)
      updateStationScoreBadge(station._uid, 'grading', null);
      updateGradingChip(station._uid, 'grading', null);

      try {
        const assessment = await callAssessment(exam.specialty, station, answer);
        results[idx] = { uid: station._uid, status: 'ok', assessment };
        updateStationFeedback(station._uid, results[idx]);
        updateStationScoreBadge(station._uid, 'ok', assessment);
        updateGradingChip(station._uid, 'ok', assessment);
      } catch (err) {
        console.warn(`[Exam] Assessment failed for "${station.title}":`, err.message);
        results[idx] = {
          uid: station._uid,
          status: 'error',
          assessment: null,
          error: err.message
        };
        updateStationFeedback(station._uid, results[idx]);
        updateStationScoreBadge(station._uid, 'error', null);
        updateGradingChip(station._uid, 'error', null);
      }

      completed += 1;
      updateGradingStatus(`Graded ${completed} of ${total} station${total === 1 ? '' : 's'}…`);
      updateHistoryWithScores(exam, results);
    });

    await Promise.all(promises);

    const assessed = results.filter((r) => r.status === 'ok' && r.assessment);
    if (assessed.length) {
      const totalScore = assessed.reduce((sum, r) => sum + r.assessment.score, 0);
      const avgScore = Math.round(totalScore / assessed.length);
      const grade = computeGrade(avgScore);
      // Phase 8: store final scores for certificate request + reveal cert section
      if (state) {
        state.finalScores = { avgScore, grade };
      }
      showCertificateSection();
      updateOverallScore(avgScore, grade);
      updateGradingStatus(
        assessed.length === total
          ? `All ${total} station${total === 1 ? '' : 's'} graded.`
          : `${assessed.length} of ${total} station${total === 1 ? '' : 's'} graded.`,
        'done'
      );
    } else {
      updateGradingStatus('Grading unavailable — check the server console.', 'error');
    }

    updateHistoryWithScores(exam, results);
  }

  /* ============================================================
     Retake / exit / resume / reset
     ============================================================ */

  function bindRetakeButton() {
    DOM.retakeBtn.addEventListener('click', () => {
      clearState();
      state = null;
      resetToSetup();
    });
  }

  function bindExitButton() {
    DOM.exitBtn.addEventListener('click', () => openModal(DOM.exitModal));

    DOM.confirmExitBtn.addEventListener('click', async () => {
      if (state) {
        pauseTimer();
        saveState(state);
        try { await syncAttemptToBackend(); } catch (_) {}
      }
      closeModal(DOM.exitModal);
      window.location.href = '/';
    });

    DOM.abandonBtn.addEventListener('click', () => {
      clearState();
      state = null;
      closeModal(DOM.exitModal);
      stopTimer();
      resetToSetup();
    });
  }

  /* ============================================================
     Phase 6 — AI Simulated Patient chat
     ============================================================ */

  function getChatForStation(uid) {
    if (!state) return [];
    if (!state.chats) state.chats = {};
    if (!Array.isArray(state.chats[uid])) state.chats[uid] = [];
    return state.chats[uid];
  }

  function getPatientName(station) {
    if (!station || !station.patient) return 'the patient';
    return station.patient.Name || station.patient.name || 'the patient';
  }

  function ensureChatPanel() {
    if (document.querySelector('.patient-chat')) return;
    const examLayout = document.querySelector('.exam-layout');
    if (!examLayout) return;

    const panel = document.createElement('section');
    panel.className = 'patient-chat';
    panel.id = 'patientChat';
    panel.setAttribute('aria-label', 'Simulated patient chat');
    panel.innerHTML =
      '<header class="patient-chat-header">' +
        '<div>' +
          '<h3 class="patient-chat-title">Simulated Patient</h3>' +
          '<p class="patient-chat-subtitle">Ask questions to practice history-taking. AI-powered, stays in character.</p>' +
        '</div>' +
      '</header>' +
      '<div class="patient-chat-messages" id="patientChatMessages" aria-live="polite"></div>' +
      '<form class="patient-chat-form" id="patientChatForm">' +
        '<input type="text" id="patientChatInput" class="patient-chat-input" placeholder="Ask the patient a question…" autocomplete="off" />' +
        '<button type="submit" class="patient-chat-send" id="patientChatSend">Send</button>' +
      '</form>';
    examLayout.appendChild(panel);

    bindChatForm();
  }

  function bindChatForm() {
    const form = document.getElementById('patientChatForm');
    const input = document.getElementById('patientChatInput');
    if (!form || !input) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      await sendPatientMessage(text);
    });
  }

  function renderChatMessages(chat, station) {
    const box = document.getElementById('patientChatMessages');
    if (!box) return;

    if (!chat || chat.length === 0) {
      const name = getPatientName(station);
      box.innerHTML =
        '<div class="patient-chat-empty">Ask ' + escapeHtml(name) + ' a question to begin. ' +
        'Try: "What brought you in today?" or "Can you describe the pain?"</div>';
      return;
    }

    const html = chat.map((m) => {
      if (m.role === 'error') {
        return '<div class="patient-chat-error">' + escapeHtml(m.content) + '</div>';
      }
      const cls = m.role === 'user' ? 'is-user' : 'is-patient';
      return '<div class="patient-chat-msg ' + cls + '">' +
        '<div class="patient-chat-bubble">' + escapeHtml(m.content) + '</div>' +
      '</div>';
    }).join('');
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }

  function showTypingIndicator() {
    const box = document.getElementById('patientChatMessages');
    if (!box) return;
    const typing = document.createElement('div');
    typing.className = 'patient-chat-typing';
    typing.id = 'patientChatTyping';
    typing.innerHTML =
      '<span class="patient-chat-typing-dot"></span>' +
      '<span class="patient-chat-typing-dot"></span>' +
      '<span class="patient-chat-typing-dot"></span>';
    box.appendChild(typing);
    box.scrollTop = box.scrollHeight;
  }

  function hideTypingIndicator() {
    const typing = document.getElementById('patientChatTyping');
    if (typing) typing.remove();
  }

  async function sendPatientMessage(text) {
    if (!state) return;
    const station = state.stations[state.currentIndex];
    if (!station) return;

    const chat = getChatForStation(station._uid);
    chat.push({ role: 'user', content: text });
    renderChatMessages(chat, station);
    saveState(state);

    const sendBtn = document.getElementById('patientChatSend');
    const input = document.getElementById('patientChatInput');
    if (sendBtn) sendBtn.disabled = true;
    if (input) input.disabled = true;
    showTypingIndicator();

    try {
      const response = await fetch('/api/exams/simulated-patient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          station: {
            title: station.title,
            scenario: station.scenario,
            patient: station.patient || {},
            vitals: station.vitals || {},
            specialty: state.specialty
          },
          messages: chat
            .filter((m) => m.role !== 'error')
            .map((m) => ({ role: m.role === 'user' ? 'user' : 'model', content: m.content }))
        })
      });

      if (!response.ok) {
        throw new Error('Patient unavailable (HTTP ' + response.status + ')');
      }
      const body = await response.json();
      if (!body.success || !body.data || !body.data.reply) {
        throw new Error('Unexpected response from patient service');
      }
      chat.push({ role: 'model', content: body.data.reply });
      saveState(state);
    } catch (err) {
      chat.push({ role: 'error', content: 'Patient did not respond: ' + err.message });
    } finally {
      hideTypingIndicator();
      renderChatMessages(chat, station);
      if (sendBtn) sendBtn.disabled = false;
      if (input) {
        input.disabled = false;
        input.focus();
      }
    }
  }
  /* ============================================================
     Phase 8 — Certificate generation
     ============================================================ */

  function showCertificateSection() {
    const section = document.getElementById('certificateSection');
    if (section) section.hidden = false;
  }

  function showCertificateError(message) {
    const errEl = document.getElementById('certificateError');
    if (!errEl) return;
    errEl.textContent = message;
    errEl.hidden = false;
  }

  function clearCertificateError() {
    const errEl = document.getElementById('certificateError');
    if (errEl) errEl.hidden = true;
  }

  async function handleCertificateRequest(event) {
    event.preventDefault();
    clearCertificateError();

    const input = document.getElementById('certificateNameInput');
    const btn = document.getElementById('certificateBtn');
    const btnLabel = document.getElementById('certificateBtnLabel');

    if (!input || !btn || !btnLabel) return;

    const recipientName = input.value.trim();
    if (!recipientName) {
      showCertificateError('Please enter your full name.');
      input.focus();
      return;
    }

    // Phase 8.1 rescue — if serverAttemptId is missing, try to persist now
    if (state && !state.serverAttemptId) {
      try {
        console.info('[Exam] Cert: no serverAttemptId — attempting rescue...');
        const rescueRes = await fetch('/api/attempts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            sessionId: getSessionId(),
            specialty: state.specialty,
            difficulty: state.difficulty || 'Moderate',
            durationMs: state.durationMs,
            stations: state.stations,
            generatedBy: state.generatedBy || 'ai'
          })
        });
        if (rescueRes.ok) {
          const rescueBody = await rescueRes.json();
          if (rescueBody.success && rescueBody.data && rescueBody.data.attemptId) {
            state.serverAttemptId = rescueBody.data.attemptId;
            await fetch(
              '/api/attempts/' + encodeURIComponent(state.serverAttemptId) + '/complete',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                  answers: state.answers || {},
                  totalActiveMs: state.totalActiveMs || 0
                })
              }
            );
            saveState(state);
            console.info('[Exam] Rescued backend attempt:', state.serverAttemptId);
          }
        }
      } catch (rescueErr) {
        console.warn('[Exam] Rescue attempt failed:', rescueErr.message);
      }
    }
    if (!state || !state.serverAttemptId) {
      showCertificateError(
        'Certificate requires a backend-saved attempt. This exam was not persisted to the server, so a certificate cannot be issued. Try generating a new exam.'
      );
      return;
    }

    if (!state.finalScores || typeof state.finalScores.avgScore !== 'number') {
      showCertificateError(
        'Assessment is not yet complete. Wait for all stations to be graded, then try again.'
      );
      return;
    }

    const { avgScore, grade } = state.finalScores;

    btn.disabled = true;
    input.disabled = true;
    btnLabel.textContent = 'Generating certificate…';

    try {
      const response = await fetch('/api/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          attemptId: state.serverAttemptId,
          sessionId: getSessionId(),
          recipientName,
          overallScore: avgScore,
          overallGrade: grade
        })
      });

      const body = await response.json().catch(() => ({}));

      if (!response.ok || !body.success || !body.data) {
        throw new Error(body.message || 'Certificate generation failed (HTTP ' + response.status + ')');
      }

      const cert = body.data;

      const resultEl = document.getElementById('certificateResult');
      const certIdEl = document.getElementById('certificateIdDisplay');
      const downloadEl = document.getElementById('certificateDownloadLink');
      const verifyEl = document.getElementById('certificateVerifyLink');

      if (certIdEl) certIdEl.textContent = cert.certificateId;
      if (downloadEl) downloadEl.href = cert.downloadUrl;
      if (verifyEl) verifyEl.href = cert.verifyUrl;
      if (resultEl) resultEl.hidden = false;

      const form = document.getElementById('certificateForm');
      if (form) form.style.display = 'none';

    } catch (err) {
      showCertificateError(err.message || 'Certificate generation failed.');
      btn.disabled = false;
      input.disabled = false;
      btnLabel.textContent = 'Generate Certificate';
    }
  }

  function bindCertificateForm() {
    const form = document.getElementById('certificateForm');
    if (!form) return;
    form.addEventListener('submit', handleCertificateRequest);
  }
  /* ============================================================
     Phase 14.5 — Dynamic specialty dropdown (from /api/specialties)
     ============================================================ */

  async function loadSpecialtiesIntoDropdown() {
    const select = DOM.specialtySelect;
    if (!select) return;

    try {
      const response = await fetch('/api/specialties', {
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) return;

      const body = await response.json();
      if (!body || !body.success || !Array.isArray(body.data) || body.data.length === 0) return;

      // Don't disrupt if the user has already made a selection
      if (select.value) return;

      select.innerHTML = '<option value="">Select a specialty…</option>';
      body.data.forEach((spec) => {
        if (!spec || !spec.name) return;
        const option = document.createElement('option');
        option.value = spec.name;
        option.textContent = spec.name;
        select.appendChild(option);
      });

      specialtiesByName = {};
      body.data.forEach((spec) => {
        if (spec && spec.name) specialtiesByName[spec.name] = spec;
      });

      // Preselect from ?specialty= URL param (used by homepage 'Live demo' modal)
      const urlParams = new URLSearchParams(window.location.search);
      const preselect = urlParams.get('specialty');
      if (preselect && Array.from(select.options).some((o) => o.value === preselect)) {
        select.value = preselect;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }

      console.info('[Exam] Loaded ' + body.data.length + ' specialties from API.');
    } catch (err) {
      console.info('[Exam] Dynamic specialties load skipped (using static options):', err.message);
    }
  }
  /* ============================================================
     Phase 14.6 — Specialty description (lazy fetch, resilient)
     ============================================================ */

  async function ensureSpecialtyMap() {
    if (specialtiesByName) return specialtiesByName;
    try {
      const response = await fetch('/api/specialties', {
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) return null;
      const body = await response.json();
      if (!body || !body.success || !Array.isArray(body.data)) return null;
      specialtiesByName = {};
      body.data.forEach((spec) => {
        if (spec && spec.name) specialtiesByName[spec.name] = spec;
      });
      return specialtiesByName;
    } catch (err) {
      console.info('[Exam] Specialty description unavailable:', err.message);
      return null;
    }
  }

  function bindSpecialtyDescription() {
    const select = DOM.specialtySelect;
    const descEl = document.getElementById('specialtyDescription');
    if (!select || !descEl) return;

    let currentRequestId = 0;

    async function update() {
      const name = select.value;
      if (!name) {
        descEl.hidden = true;
        descEl.textContent = '';
        return;
      }

      const myId = ++currentRequestId;
      const map = await ensureSpecialtyMap();
      if (myId !== currentRequestId) return; // a newer selection superseded this one

      const spec = map && map[name];
      if (spec && spec.description) {
        descEl.textContent = spec.description;
        descEl.hidden = false;
      } else {
        descEl.hidden = true;
        descEl.textContent = '';
      }
    }

    select.addEventListener('change', update);
    update();
  }
  /* ============================================================
     Phase 15 — Autosave answers to backend (throttled)
     ============================================================ */

  async function syncAttemptToBackend() {
    if (!state || !state.serverAttemptId) return;
    try {
      const response = await fetch(
        `/api/attempts/${encodeURIComponent(state.serverAttemptId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            answers: state.answers || {},
            totalActiveMs: state.totalActiveMs || 0
          })
        }
      );
      if (!response.ok) {
        console.warn('[Exam] Backend sync HTTP', response.status);
      }
    } catch (err) {
      console.warn('[Exam] Backend sync error:', err.message);
    }
  }

  let syncThrottleHandle = null;
  function scheduleSync() {
    if (syncThrottleHandle) return;
    syncThrottleHandle = setTimeout(() => {
      syncThrottleHandle = null;
      syncAttemptToBackend();
    }, 2000);
  }
  function getSessionId() {
    let sid = null;
    try { sid = localStorage.getItem('clinex_session_id'); } catch (_) {}
    if (!sid) {
      sid = 'ses-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem('clinex_session_id', sid); } catch (_) {}
    }
    return sid;
  }
  async function saveAttemptToBackend(examState, sessionId) {
    try {
      const response = await fetch('/api/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sessionId,
          specialty: examState.specialty,
          difficulty: examState.difficulty || 'Moderate',
          durationMs: examState.durationMs,
          stations: examState.stations,
          generatedBy: examState.generatedBy || 'ai'
        })
      });
      if (!response.ok) {
        console.warn('[Exam] Attempt save HTTP', response.status);
        return;
      }
      const body = await response.json();
      if (body.success && body.data && body.data.attemptId) {
        examState.serverAttemptId = body.data.attemptId;
        saveState(examState);
        console.info('[Exam] Backend attempt saved:', body.data.attemptId);
      }
    } catch (err) {
      console.warn('[Exam] Backend attempt save skipped:', err.message);
    }
  }

  async function completeAttemptOnBackend(examState) {
    if (!examState.serverAttemptId) return;
    try {
      const response = await fetch(
        '/api/attempts/' + encodeURIComponent(examState.serverAttemptId) + '/complete',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            answers: examState.answers || {},
            totalActiveMs: examState.totalActiveMs || 0
          })
        }
      );
      if (response.ok) {
        console.info('[Exam] Backend attempt completed:', examState.serverAttemptId);
      }
    } catch (err) {
      console.warn('[Exam] Backend completion skipped:', err.message);
    }
  }
  function maybeResume() {
    const saved = loadState();
    if (!saved) return false;
    if (saved.status !== 'running' && saved.status !== 'paused') return false;

    state = saved;
    const stationNum = state.currentIndex + 1;
    DOM.resumeModalText.innerHTML =
      `Your previous exam was paused on <strong>Station ${stationNum} of ` +
      `${state.stations.length}</strong> (${state.specialty}). Would you like to ` +
      `continue where you left off?`;

    openModal(DOM.resumeModal);

    DOM.resumeContinueBtn.onclick = () => {
      closeModal(DOM.resumeModal);
      if (state.pausedAt) {
        DOM.pauseLabel.textContent = 'Resume';
        DOM.pauseBtn.classList.add('is-paused');
        DOM.pauseBtn.setAttribute('aria-label', 'Resume timer');
      } else {
        state.stationEndsAt = Date.now() + Math.max(0, state.stationEndsAt - Date.now());
      }
      saveAttemptToBackend(state, getSessionId()).catch(() => {});
    showScreen('running');
      renderStation();
      updateTimerDisplay();
      lastTickAt = Date.now();
      timerHandle = setInterval(tick, 100);
    };

    DOM.resumeDiscardBtn.onclick = () => {
      closeModal(DOM.resumeModal);
      clearState();
      state = null;
      resetToSetup();
    };

    return true;
  }

  function resetToSetup() {
    stopTimer();
    if (timeUpTimeoutHandle) {
      clearTimeout(timeUpTimeoutHandle);
      timeUpTimeoutHandle = null;
    }
    document.title = 'Examination — ClinEx OSCE';
    DOM.timerBar.hidden = true;
    DOM.examMeta.hidden = true;
    DOM.exitBtn.hidden = true;
    showScreen('setup');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ============================================================
     Keyboard shortcuts
     ============================================================ */

  function bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (!state || state.status !== 'running') return;
      if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') {
        if (e.key.toLowerCase() === 'p' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); goToPreviousStation(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); handleNextClick(); }
      if (e.key.toLowerCase() === 'p') { e.preventDefault(); togglePause(); }
    });
  }

  /* ============================================================
     Init
     ============================================================ */

  function init() {
    bindModalDismissals();
    bindSetupForm();
    bindAnswerInput();
    bindPauseButton();
    bindNavigation();
    bindFinishModal();
    bindRetakeButton();
    bindExitButton();
    bindKeyboardShortcuts();
    bindCertificateForm();

    loadSpecialtiesIntoDropdown();
    bindSpecialtyDescription();

    const resumed = maybeResume();
    if (!resumed) resetToSetup();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ============================================================
     Phase 14.14 — Station progress strip (robust re-apply)
     Self-contained. Appended before the IIFE close.
     Uses a wrapper pattern for renderStation (no brace counting — the
     function contains template literals that would break a naive brace walk).
     ============================================================ */

  if (DOM && !DOM.stationProgress) {
    DOM.stationProgress = document.getElementById('stationProgress');
  }

  function renderStationProgress() {
    if (!state || !DOM.stationProgress) return;
    const current = state.currentIndex;

    DOM.stationProgress.innerHTML = '';

    state.stations.forEach((station, i) => {
      const rawAnswer = state.answers[station._uid];
      const hasAnswer = typeof rawAnswer === 'string' && rawAnswer.trim().length > 0;

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'station-progress-chip';
      chip.dataset.index = String(i);
      chip.dataset.uid = station._uid;
      chip.setAttribute('role', 'tab');

      let stateClass = '';
      let indicator = '';
      let ariaLabel = '';

      if (i === current) {
        stateClass = ' is-current';
        if (hasAnswer) indicator = '\u2713';
        chip.setAttribute('aria-current', 'true');
        ariaLabel = 'Station ' + (i + 1) + ': ' + (station.title || 'Station') + (hasAnswer ? ' \u2014 answered' : '') + ' \u2014 current';
      } else if (hasAnswer) {
        stateClass = ' is-answered';
        indicator = '\u2713';
        ariaLabel = 'Station ' + (i + 1) + ': ' + (station.title || 'Station') + ' \u2014 answered';
      } else if (i < current) {
        stateClass = ' is-missed';
        indicator = '!';
        ariaLabel = 'Station ' + (i + 1) + ': ' + (station.title || 'Station') + ' \u2014 not answered, click to revisit';
      } else {
        stateClass = ' is-pending';
        ariaLabel = 'Station ' + (i + 1) + ': ' + (station.title || 'Station') + ' \u2014 not yet visited';
      }

      chip.className += stateClass;
      chip.setAttribute('aria-label', ariaLabel);

      const numEl = document.createElement('span');
      numEl.className = 'station-progress-num';
      numEl.textContent = String(i + 1);

      const titleEl = document.createElement('span');
      titleEl.className = 'station-progress-title';
      titleEl.textContent = station.title || 'Station';

      chip.appendChild(numEl);
      chip.appendChild(titleEl);

      if (indicator) {
        const indEl = document.createElement('span');
        indEl.className = 'station-progress-indicator';
        indEl.textContent = indicator;
        chip.appendChild(indEl);
      }

      DOM.stationProgress.appendChild(chip);
    });
  }

  function goToStation(index) {
    if (!state) return;
    if (index < 0 || index >= state.stations.length) return;
    if (index === state.currentIndex) return;
    saveState(state);
    state.currentIndex = index;
    resetStationTimer();
    saveState(state);
    renderStation();
    updateTimerDisplay();
  }

  function bindStationProgressClicks() {
    if (!DOM.stationProgress) return;
    DOM.stationProgress.addEventListener('click', (e) => {
      const chip = e.target.closest('.station-progress-chip');
      if (!chip) return;
      const idx = parseInt(chip.dataset.index, 10);
      if (Number.isNaN(idx)) return;
      goToStation(idx);
    });
  }

  bindStationProgressClicks();

  // Wrap renderStation to auto-refresh the progress strip after every call.
  // Reassigning a function declaration binding is allowed in strict mode.
  (function wrapRenderStation() {
    if (typeof renderStation !== 'function') return;
    if (renderStation.__origProgressRender) return;
    var __orig = renderStation;
    renderStation = function () {
      __orig.apply(this, arguments);
      try { renderStationProgress(); } catch (_) {}
    };
    renderStation.__origProgressRender = true;
  })();

  /* ============================================================
     Phase 14.15 — "Review station" link + modal
     Timer keeps running during review. If time-up fires while the
     modal is open and advances the station, the Continue handler
     detects the mismatch and just closes without double-advancing.
     ============================================================ */

  function openReviewModal() {
    if (!state) return;
    var station = state.stations[state.currentIndex];
    if (!station) return;

    var answer = (state.answers[station._uid] || '').trim();
    var wordCount = answer ? answer.split(/\s+/).filter(Boolean).length : 0;
    var isLast = state.currentIndex === state.stations.length - 1;

    var modalEl     = document.getElementById('reviewModal');
    var eyebrow     = document.getElementById('reviewModalEyebrow');
    var title       = document.getElementById('reviewModalTitle');
    var meta        = document.getElementById('reviewModalMeta');
    var scenario    = document.getElementById('reviewModalScenario');
    var answerEl    = document.getElementById('reviewModalAnswer');
    var wcEl        = document.getElementById('reviewModalWordcount');
    var continueBtn = document.getElementById('reviewContinueBtn');

    if (eyebrow)  eyebrow.textContent  = 'Station ' + (state.currentIndex + 1) + ' of ' + state.stations.length;
    if (title)    title.textContent    = station.title || 'Station';
    if (meta)     meta.textContent     = station.difficulty || 'Moderate';
    if (scenario) scenario.textContent = station.scenario || '(no scenario provided)';

    if (answerEl) {
      if (answer) {
        answerEl.textContent = answer;
        answerEl.classList.remove('is-empty');
      } else {
        answerEl.textContent = 'You have not written anything for this station yet.';
        answerEl.classList.add('is-empty');
      }
    }

    if (wcEl) {
      wcEl.textContent = answer
        ? wordCount + ' word' + (wordCount === 1 ? '' : 's')
        : '';
    }

    if (continueBtn) {
      continueBtn.textContent = isLast ? 'Finish Exam' : 'Next Station';
    }

    if (modalEl) {
      modalEl.dataset.openedIndex = String(state.currentIndex);
      modalEl.hidden = false;
      var focusTarget = modalEl.querySelector('button');
      if (focusTarget) { try { focusTarget.focus(); } catch (_) {} }
    }
  }

  function bindReviewStation() {
    var reviewBtn   = document.getElementById('reviewStationBtn');
    var continueBtn = document.getElementById('reviewContinueBtn');

    if (reviewBtn) {
      reviewBtn.addEventListener('click', openReviewModal);
    }

    if (continueBtn) {
      continueBtn.addEventListener('click', function () {
        var modalEl = document.getElementById('reviewModal');
        var openedIndex = modalEl ? parseInt(modalEl.dataset.openedIndex, 10) : -1;
        if (modalEl) modalEl.hidden = true;

        // Only advance if the station has not already changed (e.g. via time-up)
        if (state && openedIndex === state.currentIndex && typeof advanceToNextStation === 'function') {
          advanceToNextStation();
        }
      });
    }

    // Escape closes the review modal (existing dismissal handles only
    // exitModal / finishModal / timeUpModal)
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = document.getElementById('reviewModal');
        if (m && !m.hidden) m.hidden = true;
      }
    });
  }

  bindReviewStation();

  /* ============================================================
     Phase 14.19 — Simulated patient chat (robust re-apply)
     Appended before the IIFE close. Uses unique names prefixed with
     __sp to avoid clashing with any existing Phase 6 definitions.
     ============================================================ */

  // CSS safety net — if the original .patient-chat rules were lost, add the
  // minimum styles so the panel is visible and functional.
  if (!document.getElementById('__sp-css')) {
    var __spStyle = document.createElement('style');
    __spStyle.id = '__sp-css';
    __spStyle.textContent =
      '.patient-chat{background:#fff;border:1px solid #e8eef5;border-radius:22px;' +
      'box-shadow:0 10px 30px rgba(6,21,47,.10);padding:18px 20px;display:flex;' +
      'flex-direction:column;gap:12px;max-height:520px;margin-top:20px;}' +
      '.patient-chat-header{padding-bottom:10px;border-bottom:1px solid #e8eef5;}' +
      '.patient-chat-title{font-size:.82rem;font-weight:700;text-transform:uppercase;' +
      'letter-spacing:.08em;color:#0d8f8f;margin:0 0 4px;}' +
      '.patient-chat-subtitle{font-size:.78rem;color:#6b7c93;margin:0;line-height:1.4;}' +
      '.patient-chat-messages{flex:1 1 auto;overflow-y:auto;min-height:120px;' +
      'max-height:280px;display:flex;flex-direction:column;gap:10px;' +
      'background:#f5f8fc;border-radius:8px;padding:12px;}' +
      '.patient-chat-empty{color:#6b7c93;font-size:.85rem;font-style:italic;' +
      'text-align:center;padding:20px 8px;line-height:1.5;}' +
      '.patient-chat-msg{display:flex;max-width:100%;}' +
      '.patient-chat-msg.is-user{justify-content:flex-end;}' +
      '.patient-chat-msg.is-patient{justify-content:flex-start;}' +
      '.patient-chat-bubble{max-width:85%;padding:9px 13px;border-radius:14px;' +
      'font-size:.88rem;line-height:1.5;white-space:pre-wrap;word-break:break-word;}' +
      '.patient-chat-msg.is-user .patient-chat-bubble{background:#0a1f44;color:#fff;' +
      'border-bottom-right-radius:4px;}' +
      '.patient-chat-msg.is-patient .patient-chat-bubble{background:#fff;color:#0a1f44;' +
      'border:1px solid #e8eef5;border-bottom-left-radius:4px;}' +
      '.patient-chat-error{background:rgba(192,57,43,.06);border:1px solid rgba(192,57,43,.18);' +
      'color:#c0392b;font-size:.82rem;padding:8px 12px;border-radius:8px;text-align:center;}' +
      '.patient-chat-form{display:flex;gap:8px;align-items:stretch;}' +
      '.patient-chat-input{flex:1;font:inherit;font-size:.9rem;padding:10px 14px;' +
      'border:1px solid #d5dfeb;border-radius:8px;background:#fff;color:#0a1f44;}' +
      '.patient-chat-input:focus{outline:none;border-color:#0fa3a3;' +
      'box-shadow:0 0 0 3px rgba(15,163,163,.15);}' +
      '.patient-chat-send{flex:0 0 auto;padding:10px 18px;' +
      'background:linear-gradient(135deg,#0fa3a3,#14b8b8);color:#fff;border:none;' +
      'border-radius:8px;font-weight:600;font-size:.88rem;cursor:pointer;}' +
      '.patient-chat-send:hover:not(:disabled){box-shadow:0 8px 20px rgba(15,163,163,.4);}' +
      '.patient-chat-send:disabled{opacity:.55;cursor:not-allowed;}';
    document.head.appendChild(__spStyle);
  }

  function __spGetChatForStation(uid) {
    if (!state) return [];
    if (!state.chats) state.chats = {};
    if (!Array.isArray(state.chats[uid])) state.chats[uid] = [];
    return state.chats[uid];
  }

  function __spGetPatientName(station) {
    if (!station || !station.patient) return 'the patient';
    return station.patient.Name || station.patient.name || 'the patient';
  }

  function __spEscapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function __spEnsureChatPanel() {
    if (document.querySelector('.patient-chat')) return;
    var examLayout = document.querySelector('.exam-layout');
    if (!examLayout) {
      console.warn('[Exam] Cannot render chat panel — .exam-layout not found');
      return;
    }

    var panel = document.createElement('section');
    panel.className = 'patient-chat';
    panel.id = 'patientChat';
    panel.setAttribute('aria-label', 'Simulated patient chat');
    panel.innerHTML =
      '<header class="patient-chat-header">' +
        '<div>' +
          '<h3 class="patient-chat-title">Simulated Patient</h3>' +
          '<p class="patient-chat-subtitle">Ask questions to practice history-taking. AI-powered, stays in character.</p>' +
        '</div>' +
      '</header>' +
      '<div class="patient-chat-messages" id="patientChatMessages" aria-live="polite"></div>' +
      '<form class="patient-chat-form" id="patientChatForm">' +
        '<input type="text" id="patientChatInput" class="patient-chat-input" placeholder="Ask the patient a question\u2026" autocomplete="off" />' +
        '<button type="submit" class="patient-chat-send" id="patientChatSend">Send</button>' +
      '</form>';

    examLayout.appendChild(panel);

    var form = document.getElementById('patientChatForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var input = document.getElementById('patientChatInput');
        if (!input) return;
        var text = input.value.trim();
        if (!text) return;
        input.value = '';
        __spSendPatientMessage(text);
      });
    }
  }

  function __spRenderChatMessages(chat, station) {
    var box = document.getElementById('patientChatMessages');
    if (!box) return;

    if (!chat || chat.length === 0) {
      var name = __spGetPatientName(station);
      box.innerHTML =
        '<div class="patient-chat-empty">Ask ' + __spEscapeHtml(name) + ' a question to begin. ' +
        'Try: "What brought you in today?" or "Can you describe the pain?"</div>';
      return;
    }

    var html = chat.map(function (m) {
      if (m.role === 'error') {
        return '<div class="patient-chat-error">' + __spEscapeHtml(m.content) + '</div>';
      }
      var cls = m.role === 'user' ? 'is-user' : 'is-patient';
      return '<div class="patient-chat-msg ' + cls + '">' +
        '<div class="patient-chat-bubble">' + __spEscapeHtml(m.content) + '</div>' +
      '</div>';
    }).join('');
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }

  function __spShowTyping() {
    var box = document.getElementById('patientChatMessages');
    if (!box) return;
    if (document.getElementById('patientChatTyping')) return;
    var typing = document.createElement('div');
    typing.className = 'patient-chat-typing';
    typing.id = 'patientChatTyping';
    typing.innerHTML =
      '<span class="patient-chat-typing-dot"></span>' +
      '<span class="patient-chat-typing-dot"></span>' +
      '<span class="patient-chat-typing-dot"></span>';
    box.appendChild(typing);
    box.scrollTop = box.scrollHeight;
  }

  function __spHideTyping() {
    var typing = document.getElementById('patientChatTyping');
    if (typing) typing.remove();
  }

  async function __spSendPatientMessage(text) {
    if (!state) return;
    var station = state.stations[state.currentIndex];
    if (!station) return;

    var chat = __spGetChatForStation(station._uid);
    chat.push({ role: 'user', content: text });
    __spRenderChatMessages(chat, station);
    saveState(state);

    var sendBtn = document.getElementById('patientChatSend');
    var input = document.getElementById('patientChatInput');
    if (sendBtn) sendBtn.disabled = true;
    if (input) input.disabled = true;
    __spShowTyping();

    try {
      var response = await fetch('/api/exams/simulated-patient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          station: {
            title: station.title,
            scenario: station.scenario,
            patient: station.patient || {},
            vitals: station.vitals || {},
            specialty: state.specialty
          },
          messages: chat
            .filter(function (m) { return m.role !== 'error'; })
            .map(function (m) { return { role: m.role === 'user' ? 'user' : 'model', content: m.content }; })
        })
      });

      if (!response.ok) throw new Error('Patient unavailable (HTTP ' + response.status + ')');
      var body = await response.json();
      if (!body.success || !body.data || !body.data.reply) {
        throw new Error('Unexpected response from patient service');
      }
      chat.push({ role: 'model', content: body.data.reply });
      saveState(state);
    } catch (err) {
      chat.push({ role: 'error', content: 'Patient did not respond: ' + err.message });
    } finally {
      __spHideTyping();
      __spRenderChatMessages(chat, station);
      if (sendBtn) sendBtn.disabled = false;
      if (input) { input.disabled = false; input.focus(); }
    }
  }

  // Wrap renderStation so the chat panel is created + refreshed on every call.
  // The wrapper pattern (function reassignment) is safe in strict mode inside an IIFE.
  (function __spWrapRenderStation() {
    if (typeof renderStation !== 'function') return;
    if (renderStation.__origChatRender) return;
    var __orig = renderStation;
    renderStation = function () {
      __orig.apply(this, arguments);
      try {
        __spEnsureChatPanel();
        if (state && state.stations && state.stations[state.currentIndex]) {
          var station = state.stations[state.currentIndex];
          __spRenderChatMessages(__spGetChatForStation(station._uid), station);
        }
      } catch (e) {
        console.warn('[Exam] Chat panel render failed:', e.message);
      }
    };
    renderStation.__origChatRender = true;
  })();

  console.info('[Exam] Simulated patient chat module active (Phase 14.19)');

  /* ============================================================
     Phase 14.20 — Universal chat watcher (polling)
     Runs every 500ms. If the running screen is visible and the
     chat panel is missing, it mounts it. Uses the Phase 14.19
     __spEnsureChatPanel if available; otherwise creates a minimal
     inline panel so this block is fully self-contained.
     ============================================================ */

  window.__spDebug = {
    version: '14.20',
    status: function () {
      var running = document.getElementById('runningScreen');
      return {
        runningVisible: !!(running && !running.classList.contains('hidden')),
        examLayout:     !!document.querySelector('.exam-layout'),
        chatPanel:      !!document.querySelector('.patient-chat'),
        cssSafetyNet:   !!document.getElementById('__sp-css'),
        hasEnsureFn:    typeof __spEnsureChatPanel === 'function',
        hasState:       !!state,
        currentStation: state && state.currentIndex
      };
    }
  };

  (function __spUniversalWatcher() {
    function ensureMount() {
      var running = document.getElementById('runningScreen');
      if (!running || running.classList.contains('hidden')) return;
      if (document.querySelector('.patient-chat')) return;

      var examLayout = running.querySelector('.exam-layout');
      if (!examLayout) return;

      // Prefer the Phase 14.19 __spEnsureChatPanel if it's there
      if (typeof __spEnsureChatPanel === 'function') {
        try {
          __spEnsureChatPanel();
        } catch (e) {
          console.warn('[Exam] __spEnsureChatPanel failed — falling back:', e.message);
        }
      }

      // Fallback: create the panel ourselves if Phase 14.19 functions are missing
      if (!document.querySelector('.patient-chat')) {
        var panel = document.createElement('section');
        panel.className = 'patient-chat';
        panel.id = 'patientChat';
        panel.setAttribute('aria-label', 'Simulated patient chat');
        panel.innerHTML =
          '<header class="patient-chat-header">' +
            '<div>' +
              '<h3 class="patient-chat-title">Simulated Patient</h3>' +
              '<p class="patient-chat-subtitle">Ask questions to practice history-taking. AI-powered, stays in character.</p>' +
            '</div>' +
          '</header>' +
          '<div class="patient-chat-messages" id="patientChatMessages" aria-live="polite"></div>' +
          '<form class="patient-chat-form" id="patientChatForm">' +
            '<input type="text" id="patientChatInput" class="patient-chat-input" placeholder="Ask the patient a question\u2026" autocomplete="off" />' +
            '<button type="submit" class="patient-chat-send" id="patientChatSend">Send</button>' +
          '</form>';
        examLayout.appendChild(panel);

        // Wire the form. If Phase 14.19 __spSendPatientMessage is missing,
        // bail out gracefully — user will see the form but nothing will send.
        var form = document.getElementById('patientChatForm');
        if (form) {
          form.addEventListener('submit', function (e) {
            e.preventDefault();
            var input = document.getElementById('patientChatInput');
            if (!input) return;
            var text = input.value.trim();
            if (!text) return;
            input.value = '';
            if (typeof __spSendPatientMessage === 'function') {
              __spSendPatientMessage(text);
            } else {
              console.warn('[Exam] Chat form wired but no send function available. Phase 14.19 module may be missing.');
            }
          });
        }
      }

      // Render messages for the current station if we have a chat module
      if (typeof __spGetChatForStation === 'function' && typeof __spRenderChatMessages === 'function') {
        if (state && state.stations && state.stations[state.currentIndex]) {
          try {
            var station = state.stations[state.currentIndex];
            __spRenderChatMessages(__spGetChatForStation(station._uid), station);
          } catch (e) {
            console.warn('[Exam] Chat message render failed:', e.message);
          }
        }
      }
    }

    // Immediate attempt + poll every 500ms
    ensureMount();
    var watcherId = setInterval(ensureMount, 500);

    // Safety: also try when tab becomes visible again
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') ensureMount();
    });

    console.info('[Exam] Universal chat watcher active (Phase 14.20)');
  })();

  /* ============================================================
     Phase 14.21 — Mobile chat drawer + universal mount
     On <600px the chat is a slide-up sheet. This block:
       - creates a floating "Chat" button (only visible on mobile via CSS)
       - creates a backdrop element
       - toggles the .is-open class on the patient-chat panel
       - closes on Escape
     On desktop (>=600px) the FAB is display:none and the chat is
     always visible inline in the grid.
     ============================================================ */

  (function __spMobileDrawer() {
    function ensureFabAndBackdrop() {
      if (!document.getElementById('chatToggleFab')) {
        var fab = document.createElement('button');
        fab.type = 'button';
        fab.id = 'chatToggleFab';
        fab.className = 'chat-toggle-fab';
        fab.setAttribute('aria-controls', 'patientChat');
        fab.setAttribute('aria-expanded', 'false');
        fab.innerHTML =
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' +
          '</svg>' +
          '<span>Chat with patient</span>';
        fab.addEventListener('click', openDrawer);
        document.body.appendChild(fab);
      }

      if (!document.getElementById('chatSheetBackdrop')) {
        var bd = document.createElement('div');
        bd.id = 'chatSheetBackdrop';
        bd.className = 'chat-sheet-backdrop';
        bd.addEventListener('click', closeDrawer);
        document.body.appendChild(bd);
      }
    }

    function openDrawer() {
      var panel = document.getElementById('patientChat') || document.querySelector('.patient-chat');
      var fab = document.getElementById('chatToggleFab');
      var bd = document.getElementById('chatSheetBackdrop');
      if (!panel) {
        console.warn('[Exam] openDrawer: patient chat panel not found');
        return;
      }
      panel.classList.add('is-open');
      if (fab) fab.setAttribute('aria-expanded', 'true');
      if (bd) bd.classList.add('is-open');
      var input = document.getElementById('patientChatInput');
      if (input) setTimeout(function () { input.focus(); }, 100);
    }

    function closeDrawer() {
      var panel = document.getElementById('patientChat') || document.querySelector('.patient-chat');
      var fab = document.getElementById('chatToggleFab');
      var bd = document.getElementById('chatSheetBackdrop');
      if (panel) panel.classList.remove('is-open');
      if (fab) fab.setAttribute('aria-expanded', 'false');
      if (bd) bd.classList.remove('is-open');
    }

    function watcher() {
      var running = document.getElementById('runningScreen');
      var runningVisible = running && !running.classList.contains('hidden');

      if (runningVisible) {
        ensureFabAndBackdrop();
      } else {
        // If we've left the running screen, close the drawer if it was open
        closeDrawer();
      }
    }

    // On load + poll
    watcher();
    setInterval(watcher, 500);

    // Escape closes the drawer
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var panel = document.getElementById('patientChat') || document.querySelector('.patient-chat');
      if (panel && panel.classList.contains('is-open')) {
        closeDrawer();
      }
    });

    console.info('[Exam] Mobile chat drawer active (Phase 14.21)');
  })();

  /* ============================================================
     Phase 14.22 — Synchronous chat mount wrapper
     Ensures the chat panel is created on every renderStation call
     — no reliance on polling, no reliance on the Phase 14.19 wrapper.
     Belt and suspenders: even if the polling watcher path breaks,
     this guarantees the panel exists when runningScreen is visible.
     ============================================================ */

  (function __chatForceMount22() {
    if (typeof renderStation !== 'function') {
      console.warn('[Exam] Chat force-mount: renderStation not found');
      return;
    }
    if (renderStation.__chatForceMount22) return;

    var __origRender = renderStation;

    function ensurePanel() {
      var running = document.getElementById('runningScreen');
      if (!running || running.classList.contains('hidden')) return;
      var examLayout = running.querySelector('.exam-layout');
      if (!examLayout) return;

      // Already mounted?
      if (examLayout.querySelector('.patient-chat')) return;

      // Try the Phase 14.19 ensure function first
      if (typeof __spEnsureChatPanel === 'function') {
        try {
          __spEnsureChatPanel();
          console.info('[Exam] Chat mounted via __spEnsureChatPanel (Phase 14.22)');
        } catch (e) {
          console.warn('[Exam] __spEnsureChatPanel failed:', e.message);
        }
      }

      // If still no panel, create one inline here
      if (!examLayout.querySelector('.patient-chat')) {
        var panel = document.createElement('section');
        panel.className = 'patient-chat';
        panel.id = 'patientChat';
        panel.setAttribute('aria-label', 'Simulated patient chat');
        panel.innerHTML =
          '<header class="patient-chat-header">' +
            '<div>' +
              '<h3 class="patient-chat-title">Simulated Patient</h3>' +
              '<p class="patient-chat-subtitle">Ask questions to practice history-taking. AI-powered, stays in character.</p>' +
            '</div>' +
          '</header>' +
          '<div class="patient-chat-messages" id="patientChatMessages" aria-live="polite"></div>' +
          '<form class="patient-chat-form" id="patientChatForm">' +
            '<input type="text" id="patientChatInput" class="patient-chat-input" placeholder="Ask the patient a question\u2026" autocomplete="off" />' +
            '<button type="submit" class="patient-chat-send" id="patientChatSend">Send</button>' +
          '</form>';
        examLayout.appendChild(panel);
        console.info('[Exam] Chat panel created via fallback (Phase 14.22)');

        // Wire the form
        var form = document.getElementById('patientChatForm');
        if (form) {
          form.addEventListener('submit', function (e) {
            e.preventDefault();
            var input = document.getElementById('patientChatInput');
            if (!input) return;
            var text = input.value.trim();
            if (!text) return;
            input.value = '';
            if (typeof __spSendPatientMessage === 'function') {
              __spSendPatientMessage(text);
            } else {
              console.warn('[Exam] No __spSendPatientMessage available — cannot send');
            }
          });
        }
      }

      // Render messages for current station
      if (typeof __spGetChatForStation === 'function' && typeof __spRenderChatMessages === 'function') {
        if (state && state.stations && state.stations[state.currentIndex]) {
          try {
            var station = state.stations[state.currentIndex];
            __spRenderChatMessages(__spGetChatForStation(station._uid), station);
          } catch (e) {
            console.warn('[Exam] Chat message render failed:', e.message);
          }
        }
      }
    }

    renderStation = function () {
      __origRender.apply(this, arguments);
      try { ensurePanel(); }
      catch (e) { console.warn('[Exam] Chat force-mount failed:', e.message); }
    };
    renderStation.__chatForceMount22 = true;

    console.info('[Exam] Chat force-mount wrapper installed (Phase 14.22)');
  })();

  /* ============================================================
     Phase 14.23 — Layout normalizer
     - Moves .patient-chat to be a direct child of .exam-layout if it isn't
     - Removes duplicate .patient-chat panels
     - Clears any inline styles left over from mobile-sheet experiments
     Grid areas on desktop/tablet/mobile rely on direct children, so this
     guarantees the layout works even if earlier code appended the chat
     to the wrong parent.
     ============================================================ */

  (function __spNormalizeLayout23() {
    function normalize() {
      var running = document.getElementById('runningScreen');
      if (!running || running.classList.contains('hidden')) return;

      var layout = running.querySelector('.exam-layout');
      if (!layout) return;

      // Remove duplicate chat panels if any
      var chats = running.querySelectorAll('.patient-chat');
      if (chats.length > 1) {
        for (var i = 1; i < chats.length; i++) {
          chats[i].remove();
        }
      }

      // Ensure chat is a direct child of .exam-layout
      var chat = running.querySelector('.patient-chat');
      if (chat && chat.parentElement !== layout) {
        layout.appendChild(chat);
      }

      // Ensure answer + station are direct children too (defensive)
      var answer = layout.querySelector('.answer-panel') || running.querySelector('.answer-panel');
      if (answer && answer.parentElement !== layout) {
        layout.appendChild(answer);
      }
      var station = layout.querySelector('.station-panel') || running.querySelector('.station-panel');
      if (station && station.parentElement !== layout) {
        layout.appendChild(station);
      }

      // Clear any stale inline positioning from earlier sheet toggles
      if (chat) {
        chat.style.position = '';
        chat.style.transform = '';
        chat.style.visibility = '';
        chat.style.pointerEvents = '';
        chat.style.zIndex = '';
        chat.style.top = '';
        chat.style.bottom = '';
        chat.style.left = '';
        chat.style.right = '';
        chat.style.width = '';
        chat.style.height = '';
        chat.style.maxHeight = '';
        chat.classList.remove('is-open');
      }
    }

    normalize();
    setInterval(normalize, 700);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') normalize();
    });

    console.info('[Exam] Layout normalizer active (Phase 14.23)');
  })();

  /* ============================================================
     Phase 14.24 — Toggle body.is-exam-running
     Desktop CSS locks the viewport when this class is on the body
     (only while the running screen is visible). Setup and results
     screens keep normal page scrolling.
     ============================================================ */

  (function __spBodyRunningClass24() {
    function sync() {
      var r = document.getElementById('runningScreen');
      var isRunning = !!(r && !r.classList.contains('hidden'));
      if (isRunning) {
        document.body.classList.add('is-exam-running');
      } else {
        document.body.classList.remove('is-exam-running');
      }
    }

    // Instant reaction to screen changes
    var rs = document.getElementById('runningScreen');
    if (rs && typeof MutationObserver === 'function') {
      try {
        new MutationObserver(sync).observe(rs, { attributes: true, attributeFilter: ['class'] });
      } catch (_) { /* ignore */ }
    }

    // Belt and suspenders — poll every 300ms
    setInterval(sync, 300);
    document.addEventListener('visibilitychange', sync);
    sync();

    console.info('[Exam] Body running-class sync active (Phase 14.24)');
  })();

      /* ============================================================
     Phase 14.29 — Voice dictation for the answer textarea
     Uses Web Speech API. No server call, no API key, no deps.

     - Mic button in the answer panel header (auto-inserted)
     - Live interim + final transcription in the textarea
     - Inserts at cursor position; autosave fires via input event
     - Auto-stops on station change / screen change / exam completion
     - Graceful fallback: button hidden if unsupported
     ============================================================ */

  (function __voiceDictation29() {
    var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.info('[Exam] Voice dictation not supported in this browser');
      return;
    }

    var recognition = null;
    var isListening = false;
    var pendingStart = false;

    // Snapshot of textarea state at dictation start
    var baseBefore = '';
    var baseAfter = '';

    // Accumulated transcripts
    var finalTranscript = '';
    var interimTranscript = '';

    var micBtn = null;

    /* ---------- Message toast ---------- */

    function showVoiceMessage(msg, isError) {
      var panel = document.querySelector('.answer-panel');
      if (!panel) return;

      var existing = panel.querySelector('.voice-message');
      if (!msg) {
        if (existing) existing.remove();
        return;
      }

      if (!existing) {
        existing = document.createElement('div');
        existing.className = 'voice-message';
        existing.setAttribute('role', 'status');
        existing.setAttribute('aria-live', 'polite');
        var header = panel.querySelector('.answer-header');
        if (header) {
          header.parentNode.insertBefore(existing, header.nextSibling);
        } else {
          panel.appendChild(existing);
        }
      }

      existing.textContent = msg;
      existing.classList.toggle('is-error', !!isError);
    }

    /* ---------- Button state ---------- */

    function updateButtonState() {
      if (!micBtn) return;
      micBtn.classList.toggle('is-listening', isListening);
      micBtn.setAttribute('aria-pressed', String(isListening));
      micBtn.setAttribute('aria-label',
        isListening ? 'Stop voice dictation' :
        pendingStart ? 'Starting voice input…' :
        'Start voice dictation'
      );
      micBtn.title =
        isListening ? 'Stop dictation' :
        'Voice dictation (speak to type)';
    }

    /* ---------- Create + insert button ---------- */

    function createMicButton() {
      var header = document.querySelector('.answer-header');
      if (!header) return;
      if (header.querySelector('.voice-mic-btn')) return;

      micBtn = document.createElement('button');
      micBtn.type = 'button';
      micBtn.id = 'voiceMicBtn';
      micBtn.className = 'voice-mic-btn';
      micBtn.setAttribute('aria-label', 'Start voice dictation');
      micBtn.setAttribute('aria-pressed', 'false');
      micBtn.title = 'Voice dictation (speak to type)';
      micBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>' +
          '<path d="M19 10v2a7 7 0 0 1-14 0v-2"/>' +
          '<line x1="12" y1="19" x2="12" y2="22"/>' +
        '</svg>';

      micBtn.addEventListener('click', toggleDictation);

      // Wrap autosave in a right-aligned group so layout stays clean
      var autosave = header.querySelector('.autosave-indicator');
      var rightGroup = header.querySelector('.answer-header-right');
      if (!rightGroup) {
        rightGroup = document.createElement('div');
        rightGroup.className = 'answer-header-right';
        if (autosave) {
          autosave.parentNode.removeChild(autosave);
          rightGroup.appendChild(autosave);
        }
        header.appendChild(rightGroup);
      }
      if (autosave && autosave.parentNode === rightGroup) {
        rightGroup.insertBefore(micBtn, autosave);
      } else {
        rightGroup.appendChild(micBtn);
      }
    }

    /* ---------- Toggle ---------- */

    function toggleDictation() {
      if (isListening) {
        stopDictation();
      } else if (!pendingStart) {
        startDictation();
      }
    }

    /* ---------- Start ---------- */

    function startDictation() {
      var textarea = document.getElementById('answerText');
      if (!textarea) {
        showVoiceMessage('Cannot start dictation: textarea not found.', true);
        return;
      }

      // Snapshot cursor position and text before/after
      var cursorPos = (typeof textarea.selectionStart === 'number')
        ? textarea.selectionStart
        : textarea.value.length;
      baseBefore = textarea.value.slice(0, cursorPos);
      baseAfter = textarea.value.slice(cursorPos);

      finalTranscript = '';
      interimTranscript = '';

      pendingStart = true;
      updateButtonState();

      try {
        recognition = new SpeechRecognition();
      } catch (e) {
        pendingStart = false;
        updateButtonState();
        showVoiceMessage('Voice unavailable: ' + e.message, true);
        return;
      }

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';

      recognition.onstart = function () {
        pendingStart = false;
        isListening = true;
        updateButtonState();
        showVoiceMessage('Listening… speak your findings', false);
        // Prevent manual edits during dictation to avoid conflicts
        try { textarea.readOnly = true; } catch (_) {}
      };

      recognition.onresult = function (event) {
        interimTranscript = '';

        for (var i = event.resultIndex; i < event.results.length; i++) {
          var transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }

        // Rebuild textarea value
        var newValue = baseBefore + finalTranscript + interimTranscript + baseAfter;
        textarea.value = newValue;

        // Move cursor to end of dictated text
        var cursorAt = baseBefore.length + finalTranscript.length + interimTranscript.length;
        try { textarea.setSelectionRange(cursorAt, cursorAt); } catch (_) {}

        // Trigger autosave via input event (autosave debounces)
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      };

      recognition.onerror = function (event) {
        pendingStart = false;
        isListening = false;
        updateButtonState();
        try { textarea.readOnly = false; } catch (_) {}

        var err = event.error || 'unknown';
        var msg;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          msg = 'Microphone permission denied. Check your browser settings.';
        } else if (err === 'no-speech') {
          msg = 'No speech detected. Tap the mic to try again.';
        } else if (err === 'network') {
          msg = 'Voice needs an internet connection to work.';
        } else if (err === 'audio-capture') {
          msg = 'No microphone found. Check your device.';
        } else if (err === 'aborted') {
          return; // user stopped — not an error
        } else {
          msg = 'Voice error: ' + err;
        }
        showVoiceMessage(msg, true);
        console.warn('[Voice] Recognition error:', err);
      };

      recognition.onend = function () {
        // If user didn't manually stop, restart (continuous listening)
        if (isListening && recognition) {
          try {
            recognition.start();
          } catch (e) {
            // Restart failed — stop cleanly
            stopDictation();
          }
        }
      };

      try {
        recognition.start();
      } catch (e) {
        pendingStart = false;
        isListening = false;
        updateButtonState();
        showVoiceMessage('Could not start voice input: ' + e.message, true);
        console.warn('[Voice] start() threw:', e.message);
      }
    }

    /* ---------- Stop ---------- */

    function stopDictation() {
      isListening = false;
      pendingStart = false;

      var r = recognition;
      recognition = null;

      if (r) {
        // Detach handlers first to prevent onend from restarting
        try {
          r.onresult = null;
          r.onerror = null;
          r.onend = null;
          r.onstart = null;
        } catch (_) {}
        try { r.stop(); } catch (_) {}
      }

      var textarea = document.getElementById('answerText');
      if (textarea) {
        try { textarea.readOnly = false; } catch (_) {}
        // Move cursor to end of inserted text
        if (finalTranscript) {
          var endPos = baseBefore.length + finalTranscript.length;
          try { textarea.setSelectionRange(endPos, endPos); } catch (_) {}
        }
        // Fire one final input event so autosave syncs the last chunk
        if (finalTranscript || interimTranscript) {
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }

      updateButtonState();
      showVoiceMessage('');
    }

    /* ---------- Auto-stop on station change / screen change ---------- */

    (function wrapRenderStation() {
      if (typeof renderStation !== 'function') return;
      if (renderStation.__voiceGuard29) return;
      var orig = renderStation;
      renderStation = function () {
        if (isListening || pendingStart) {
          try { stopDictation(); } catch (_) {}
        }
        orig.apply(this, arguments);
      };
      renderStation.__voiceGuard29 = true;
    })();

    (function wrapShowScreen() {
      if (typeof showScreen !== 'function') return;
      if (showScreen.__voiceGuard29) return;
      var orig = showScreen;
      showScreen = function (name) {
        if (name !== 'running' && (isListening || pendingStart)) {
          try { stopDictation(); } catch (_) {}
        }
        orig.apply(this, arguments);
      };
      showScreen.__voiceGuard29 = true;
    })();

    /* ---------- Init ---------- */

    function init() {
      createMicButton();
      console.info('[Exam] Voice dictation ready. Language:', navigator.language || 'en-US');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();

  /* ============================================================
     Phase 14.30 — Specialty picker modal with search
     Replaces the native <select> with a button + searchable modal.
     The <select> stays in the DOM as the source of truth — all
     existing code (URL preselect, description binding, validation)
     continues to work unchanged.
     ============================================================ */

  (function __specialtyPicker30() {
    var overlay = null;
    var modal = null;
    var searchInput = null;
    var listWrap = null;
    var chipsWrap = null;
    var footer = null;
    var clearBtn = null;
    var pickerBtn = null;
    var selectEl = null;

    var dataCache = null;      // Array of { name, category, description }
    var dataPromise = null;
    var activeCategory = 'all';
    var searchQuery = '';
    var previousFocus = null;

    /* ---------- Fetch specialties (cached) ---------- */

    function fetchData() {
      if (dataCache) return Promise.resolve(dataCache);
      if (dataPromise) return dataPromise;

      dataPromise = fetch('/api/specialties', { headers: { Accept: 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (body) {
          if (!body || !body.success || !Array.isArray(body.data)) {
            throw new Error('Unexpected response');
          }
          dataCache = body.data;
          return dataCache;
        })
        .catch(function (err) {
          console.info('[SpecialtyPicker] Fetch failed, using static options:', err.message);
          dataPromise = null;
          return null;
        });

      return dataPromise;
    }

    /* ---------- Data access ---------- */

    function items() {
      if (dataCache) {
        return dataCache
          .filter(function (s) { return s && s.name; })
          .map(function (s) {
            return {
              name: s.name,
              value: s.name,
              category: s.category || 'Other'
            };
          });
      }
      // Fallback: read from the select's static options
      if (!selectEl) return [];
      var out = [];
      for (var i = 0; i < selectEl.options.length; i++) {
        var opt = selectEl.options[i];
        if (!opt.value) continue;
        out.push({ name: opt.value, value: opt.value, category: 'Other' });
      }
      return out;
    }

    function categories() {
      var set = {};
      items().forEach(function (it) {
        if (it.category) set[it.category] = true;
      });
      return Object.keys(set).sort();
    }

    /* ---------- Button ---------- */

    function createButton() {
      if (pickerBtn) return;
      if (!selectEl) return;

      pickerBtn = document.createElement('button');
      pickerBtn.type = 'button';
      pickerBtn.id = 'specialtyPickerBtn';
      pickerBtn.className = 'specialty-picker-btn is-placeholder';
      pickerBtn.setAttribute('aria-haspopup', 'dialog');
      pickerBtn.setAttribute('aria-controls', 'specialtyPickerModal');
      pickerBtn.innerHTML =
        '<span class="specialty-picker-value">Select a specialty\u2026</span>' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<polyline points="6 9 12 15 18 9"/>' +
        '</svg>';
      pickerBtn.addEventListener('click', openModal);

      // Insert button before select, then visually hide the select
      selectEl.parentNode.insertBefore(pickerBtn, selectEl);
      selectEl.classList.add('specialty-picker-hidden-select');
      selectEl.setAttribute('tabindex', '-1');
      selectEl.setAttribute('aria-hidden', 'true');

      // Redirect select.focus() -> button.focus() (used by handleStartExam
      // when validation fails with no specialty selected)
      selectEl.addEventListener('focus', function () {
        if (pickerBtn) pickerBtn.focus();
      });

      // Sync button label whenever the select value changes (URL preselect,
      // description binding, manual programming)
      selectEl.addEventListener('change', updateButtonLabel);

      // Point the label at the button for accessibility
      var label = document.querySelector('label[for="specialtySelect"]');
      if (label) label.setAttribute('for', 'specialtyPickerBtn');

      updateButtonLabel();
    }

    function updateButtonLabel() {
      if (!pickerBtn || !selectEl) return;
      var val = selectEl.value || '';
      var valueEl = pickerBtn.querySelector('.specialty-picker-value');
      if (val) {
        valueEl.textContent = val;
        pickerBtn.classList.remove('is-placeholder');
        pickerBtn.setAttribute('aria-label', 'Change specialty — currently ' + val);
      } else {
        valueEl.textContent = 'Select a specialty\u2026';
        pickerBtn.classList.add('is-placeholder');
        pickerBtn.setAttribute('aria-label', 'Choose a specialty');
      }
    }

    /* ---------- Modal shell ---------- */

    function createModal() {
      if (overlay) return;

      overlay = document.createElement('div');
      overlay.className = 'specialty-picker-overlay';
      overlay.id = 'specialtyPickerModal';
      overlay.hidden = true;
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'specialtyPickerTitle');
      overlay.innerHTML =
        '<div class="specialty-picker-backdrop" data-sp-close></div>' +
        '<div class="specialty-picker-modal" role="document">' +
          '<header class="specialty-picker-header">' +
            '<h2 class="specialty-picker-title" id="specialtyPickerTitle">Choose a Specialty</h2>' +
            '<button type="button" class="specialty-picker-close" aria-label="Close specialty picker" data-sp-close>' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<line x1="18" y1="6" x2="6" y2="18"/>' +
                '<line x1="6" y1="6" x2="18" y2="18"/>' +
              '</svg>' +
            '</button>' +
          '</header>' +
          '<div class="specialty-picker-search-wrap">' +
            '<span class="specialty-picker-search-icon" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<circle cx="11" cy="11" r="8"/>' +
                '<line x1="21" y1="21" x2="16.65" y2="16.65"/>' +
              '</svg>' +
            '</span>' +
            '<input type="search" class="specialty-picker-search" id="specialtyPickerSearch" placeholder="Search specialties\u2026" autocomplete="off" />' +
          '</div>' +
          '<div class="specialty-picker-chips" id="specialtyPickerChips"></div>' +
          '<div class="specialty-picker-list-wrap">' +
            '<div class="specialty-picker-list" id="specialtyPickerList"></div>' +
          '</div>' +
          '<footer class="specialty-picker-footer">' +
            '<span id="specialtyPickerCount">22 specialties</span>' +
            '<button type="button" class="specialty-picker-clear-btn" id="specialtyPickerClear" hidden>Clear selection</button>' +
          '</footer>' +
        '</div>';

      document.body.appendChild(overlay);

      modal = overlay.querySelector('.specialty-picker-modal');
      searchInput = overlay.querySelector('.specialty-picker-search');
      listWrap = overlay.querySelector('.specialty-picker-list');
      chipsWrap = overlay.querySelector('.specialty-picker-chips');
      footer = overlay.querySelector('#specialtyPickerCount');
      clearBtn = overlay.querySelector('#specialtyPickerClear');

      // Close triggers
      overlay.addEventListener('click', function (e) {
        if (e.target.closest('[data-sp-close]')) closeModal();
      });

      // Escape closes
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && overlay && !overlay.hidden) {
          closeModal();
        }
      });

      // Search input
      searchInput.addEventListener('input', function () {
        searchQuery = searchInput.value || '';
        renderList();
      });

      // Clear selection
      clearBtn.addEventListener('click', function () {
        setSelection('');
        closeModal();
      });
    }

    /* ---------- Open / close ---------- */

    function openModal() {
      if (!overlay) return;
      previousFocus = document.activeElement;
      overlay.hidden = false;
      searchQuery = '';
      activeCategory = 'all';
      if (searchInput) searchInput.value = '';

      // Show loading state until data arrives
      if (!dataCache) {
        listWrap.innerHTML = '<div class="specialty-picker-loading">Loading specialties\u2026</div>';
        chipsWrap.innerHTML = '';
      }

      fetchData().then(function () {
        renderChips();
        renderList();
      });

      // Focus the search input
      setTimeout(function () {
        if (searchInput) try { searchInput.focus(); } catch (_) {}
      }, 60);
    }

    function closeModal() {
      if (!overlay) return;
      overlay.hidden = true;
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus(); } catch (_) {}
      }
      previousFocus = null;
    }

    /* ---------- Render chips ---------- */

    function renderChips() {
      if (!chipsWrap) return;
      var cats = categories();
      if (!cats.length) {
        chipsWrap.innerHTML = '';
        return;
      }
      chipsWrap.innerHTML = '';

      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'specialty-picker-chip' + (activeCategory === 'all' ? ' is-active' : '');
      all.textContent = 'All';
      all.addEventListener('click', function () {
        activeCategory = 'all';
        renderChips();
        renderList();
      });
      chipsWrap.appendChild(all);

      cats.forEach(function (cat) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'specialty-picker-chip' + (activeCategory === cat ? ' is-active' : '');
        chip.textContent = cat;
        chip.addEventListener('click', function () {
          activeCategory = cat;
          renderChips();
          renderList();
        });
        chipsWrap.appendChild(chip);
      });
    }

    /* ---------- Render list ---------- */

    function renderList() {
      if (!listWrap) return;

      var all = items();
      var q = searchQuery.trim().toLowerCase();
      var filtered = all.filter(function (it) {
        if (activeCategory !== 'all' && it.category !== activeCategory) return false;
        if (q && it.name.toLowerCase().indexOf(q) === -1) return false;
        return true;
      });

      // Update footer count
      if (footer) {
        if (filtered.length === all.length) {
          footer.textContent = all.length + ' specialties';
        } else {
          footer.textContent = 'Showing ' + filtered.length + ' of ' + all.length;
        }
      }

      // Clear selection button visibility
      if (clearBtn) {
        clearBtn.hidden = !(selectEl && selectEl.value);
      }

      if (!filtered.length) {
        listWrap.innerHTML = '';
        var empty = document.createElement('div');
        empty.className = 'specialty-picker-empty';
        empty.innerHTML =
          'No specialties match your search.' +
          '<br><button type="button" id="spClearSearch">Clear search</button>';
        listWrap.appendChild(empty);
        var clearSearch = empty.querySelector('#spClearSearch');
        if (clearSearch) {
          clearSearch.addEventListener('click', function () {
            searchQuery = '';
            if (searchInput) searchInput.value = '';
            renderList();
            if (searchInput) try { searchInput.focus(); } catch (_) {}
          });
        }
        return;
      }

      listWrap.innerHTML = '';
      var currentVal = selectEl ? selectEl.value : '';

      filtered.forEach(function (it) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'specialty-picker-item' + (it.value === currentVal ? ' is-selected' : '');
        item.setAttribute('data-value', it.value);

        var nameEl = document.createElement('span');
        nameEl.className = 'specialty-picker-item-name';
        nameEl.textContent = it.name;
        item.appendChild(nameEl);

        if (it.value === currentVal) {
          var check = document.createElement('span');
          check.className = 'specialty-picker-item-check';
          check.setAttribute('aria-hidden', 'true');
          check.innerHTML =
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
              '<polyline points="20 6 9 17 4 12"/>' +
            '</svg>';
          item.appendChild(check);
        }

        item.addEventListener('click', function () {
          setSelection(it.value);
          closeModal();
        });

        listWrap.appendChild(item);

        // Scroll selected item into view
        if (it.value === currentVal) {
          setTimeout(function () {
            try { item.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
          }, 80);
        }
      });
    }

    /* ---------- Selection ---------- */

    function setSelection(value) {
      if (!selectEl) return;
      selectEl.value = value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      updateButtonLabel();
    }

    /* ---------- Init ---------- */

    function init() {
      selectEl = document.getElementById('specialtySelect');
      if (!selectEl) {
        console.info('[SpecialtyPicker] No #specialtySelect found — skipping');
        return;
      }
      createButton();
      createModal();
      fetchData();
      console.info('[SpecialtyPicker] Ready (Phase 14.30)');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();

  
  /* ============================================================
     Phase 14.32 — Swipe left/right between stations (mobile/tablet)
     - Swipe LEFT  → next station  (same as clicking Next)
     - Swipe RIGHT → previous station (no-op at station 1)
     - Ignores: taps on buttons/inputs/textarea/links, chat panel,
       open modals, specialty picker, multi-touch, slow drags, and
       vertical scrolls (requires horizontal dominance)
     - Only active when running screen is visible and viewport ≤ 900px
     - Auto-scrolls to top after a successful swipe
     ============================================================ */

  (function __swipeNav32() {
    var SWIPE_MIN_PX = 60;         // minimum horizontal travel
    var SWIPE_MAX_DURATION_MS = 700; // ignore slow drags
    var HORIZ_DOMINANCE = 1.5;     // |dx| must exceed |dy| * this

    var startX = 0;
    var startY = 0;
    var startT = 0;
    var tracking = false;

    /* ---------- Safety cleanup: clear any leftover inline display ---------- */
    (function cleanupStuckPanels() {
      ['station-panel', 'answer-panel', 'patient-chat'].forEach(function (cls) {
        var el = document.querySelector('.' + cls);
        if (el && el.style.display === 'none') {
          el.style.removeProperty('display');
        }
      });
      var layout = document.querySelector('.exam-layout');
      if (layout) {
        if (layout.classList.contains('is-tab-station') || layout.classList.contains('is-tab-notes')) {
          layout.classList.remove('is-tab-station', 'is-tab-notes');
        }
      }
    })();

    function isSwipeEnabled() {
      if (!state || state.status !== 'running') return false;
      if (!window.matchMedia) return false;
      if (!window.matchMedia('(max-width: 900px)').matches) return false;
      var running = document.getElementById('runningScreen');
      if (!running || running.classList.contains('hidden')) return false;
      return true;
    }

    function isInteractiveTarget(target) {
      if (!target) return false;
      var el = target;
      while (el && el !== document.body) {
        var tag = (el.tagName || '').toUpperCase();
        if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'BUTTON' ||
            tag === 'A' || tag === 'SELECT' || tag === 'LABEL') {
          return true;
        }
        if (el.classList) {
          if (el.classList.contains('patient-chat')) return true;
          if (el.classList.contains('modal') && !el.hidden) return true;
          if (el.classList.contains('specialty-picker-overlay') && !el.hidden) return true;
        }
        if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return true;
        el = el.parentElement;
      }
      return false;
    }

    function scrollToTopIfNotModal() {
      // If a modal opened (finish/time-up), don't scroll the page behind it
      setTimeout(function () {
        var anyModal = document.querySelector('.modal:not([hidden])');
        if (!anyModal) {
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {}
        }
      }, 50);
    }

    function onStart(e) {
      if (!isSwipeEnabled()) { tracking = false; return; }
      if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
      if (isInteractiveTarget(e.target)) { tracking = false; return; }
      var t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startT = Date.now();
      tracking = true;
    }

    function onEnd(e) {
      if (!tracking) return;
      tracking = false;
      if (!e.changedTouches || !e.changedTouches.length) return;

      var t = e.changedTouches[0];
      var dx = t.clientX - startX;
      var dy = t.clientY - startY;
      var dt = Date.now() - startT;

      if (dt > SWIPE_MAX_DURATION_MS) return;

      var absX = Math.abs(dx);
      var absY = Math.abs(dy);
      if (absX < SWIPE_MIN_PX) return;
      if (absX < absY * HORIZ_DOMINANCE) return;

      var beforeIdx = state ? state.currentIndex : -1;

      if (dx < 0) {
        // Swipe LEFT → next station
        if (typeof handleNextClick === 'function') handleNextClick();
        var afterIdx = state ? state.currentIndex : -1;
        if (afterIdx !== beforeIdx) {
          scrollToTopIfNotModal();
          console.info('[Swipe] Left → station ' + (afterIdx + 1));
        }
      } else {
        // Swipe RIGHT → previous station
        if (typeof goToPreviousStation === 'function') goToPreviousStation();
        var afterIdx2 = state ? state.currentIndex : -1;
        if (afterIdx2 !== beforeIdx) {
          scrollToTopIfNotModal();
          console.info('[Swipe] Right → station ' + (afterIdx2 + 1));
        }
      }
    }

    function onCancel() {
      tracking = false;
    }

    // passive: true keeps scroll smooth on mobile
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onCancel, { passive: true });

    // Debug helper — inspect from console
    window.__swipeDebug = function () {
      return {
        enabled: isSwipeEnabled(),
        viewport: window.innerWidth,
        mediaMax900: window.matchMedia ? window.matchMedia('(max-width: 900px)').matches : false,
        tracking: tracking,
        lastStartX: startX,
        lastStartY: startY,
        swipeMinPx: SWIPE_MIN_PX,
        horizDominance: HORIZ_DOMINANCE
      };
    };

    console.info('[Exam] Swipe navigation active (Phase 14.32)');
  })();

  /* ============================================================
     Phase 14.34 — Animated patient preview integration
     - Avatar in chat header (48px) — click to speak last message
     - Auto-speak toggle — persisted in localStorage
     - Expression changes from user empathy / patient emotion
     - "Meet your patient" row for communication stations
     - Uses Web Speech Synthesis (free, browser-native)
     ============================================================ */

  (function __patientAvatar34() {
    var AUTO_SPEAK_KEY = 'clinex_autospeak_v1';

    var autoSpeak = (function () {
      try { var __v = localStorage.getItem(AUTO_SPEAK_KEY); if (__v === null) return true; return __v === '1'; } catch (e) { return true; }
    })();

    var chatAvatar = null;
    var previewAvatar = null;
    var lastPatientText = '';
    var lastPatientCount = 0;
    var chatObserver = null;
    var currentStationUid = null;

    /* ---------- TTS support ---------- */

    function isSupported() {
      return typeof window.speechSynthesis !== 'undefined' &&
             typeof window.SpeechSynthesisUtterance !== 'undefined';
    }

    function pickVoiceForPatient(patient) {
      try {
        var voices = window.speechSynthesis.getVoices() || [];
        if (!voices.length) return null;
        var sex = String(patient && (patient.Sex || patient.sex) || '').toLowerCase();
        var isFemale = sex.indexOf('f') === 0;
        var lang = (navigator.language || 'en-US').toLowerCase();
        var langPrefix = lang.split('-')[0];
        var best = null;
        var score = -1;
        voices.forEach(function (v) {
          var s = 0;
          if (v.lang && v.lang.toLowerCase().indexOf(langPrefix) === 0) s += 3;
          var name = (v.name || '').toLowerCase();
          if (isFemale && /female|woman|samantha|susan|karen|serena|victoria/.test(name)) s += 2;
          if (!isFemale && /male|man|daniel|alex|david|mark|george/.test(name)) s += 2;
          if (v.localService) s += 1;
          if (s > score) { score = s; best = v; }
        });
        return best || voices[0];
      } catch (e) { return null; }
    }

    function speak(text, opts) {
      opts = opts || {};
      if (!isSupported() || !text) return;
      try { window.speechSynthesis.cancel(); } catch (e) {}

      var utt = new window.SpeechSynthesisUtterance(String(text));
      utt.rate = opts.rate || 0.95;
      utt.pitch = opts.pitch || 1;

      var voice = pickVoiceForPatient(opts.patient);
      if (voice) {
        utt.voice = voice;
        utt.lang = voice.lang;
      } else {
        utt.lang = navigator.language || 'en-US';
      }

      var avatarEl = opts.avatarEl || chatAvatar;
      utt.onstart = function () {
        if (avatarEl && window.PatientAvatar) window.PatientAvatar.setSpeaking(avatarEl, true);
      };
      utt.onend = function () {
        if (avatarEl && window.PatientAvatar) window.PatientAvatar.setSpeaking(avatarEl, false);
      };
      utt.onerror = function () {
        if (avatarEl && window.PatientAvatar) window.PatientAvatar.setSpeaking(avatarEl, false);
      };

      try { window.speechSynthesis.speak(utt); } catch (e) {}
    }

    function stopSpeaking() {
      try { window.speechSynthesis.cancel(); } catch (e) {}
      if (chatAvatar && window.PatientAvatar) window.PatientAvatar.setSpeaking(chatAvatar, false);
      if (previewAvatar && window.PatientAvatar) window.PatientAvatar.setSpeaking(previewAvatar, false);
    }

    /* ---------- Expression detection ---------- */

    function detectUserExpression(text) {
      if (!text) return null;
      var t = String(text).toLowerCase();
      if (/\b(sorry|sad to hear|must be (hard|difficult|scary|frightening)|can imagine|how (are you|do you) feel|tell me more|that must be|take your time|worried about|understand)\b/.test(t)) {
        return 'concerned';
      }
      if (/\b(we can help|there (is|are) options|treatment option|good news|congratulat|relieved|reassure|manageable|support|plan|together)\b/.test(t)) {
        return 'relieved';
      }
      return null;
    }

    function detectPatientExpression(text) {
      if (!text) return null;
      var t = String(text).toLowerCase();
      if (/\b(scared|afraid|worried|frightened|anxious|nervous|upset|sad|depressed|concerned)\b/.test(t)) {
        return 'concerned';
      }
      if (/\b(relieved|thank|grateful|happy|better|reassured|okay|fine)\b/.test(t)) {
        return 'relieved';
      }
      return null;
    }

    /* ---------- Station helpers ---------- */

    function isRunningScreen() {
      var running = document.getElementById('runningScreen');
      return !!(running && !running.classList.contains('hidden'));
    }

    function getCurrentStation() {
      if (typeof state !== 'undefined' && state &&
          state.stations && state.stations[state.currentIndex]) {
        return state.stations[state.currentIndex];
      }
      return null;
    }

    function getCurrentPatient() {
      var st = getCurrentStation();
      return st ? st.patient : null;
    }

    function isCommunicationStation(station) {
      if (!station) return false;
      if (typeof state !== 'undefined' && state &&
          (state.specialty === 'Communication & Ethics' ||
           state.specialty === 'Communication and Ethics' ||
           /communication/i.test(state.specialty || ''))) {
        return true;
      }
      var t = String(station.title || '').toLowerCase();
      if (/break.*bad news|spikes|consent|capacity|dnacpr|resuscitation|difficult conversation|deliver.*news|discharge|safeguard|end.of.life|palliative|breaking bad news/.test(t)) {
        return true;
      }
      var sc = String(station.scenario || '').toLowerCase();
      if (/break.*bad news|give.*news|explain.*diagnosis|discuss.*diagnosis|difficult conversation|dnacpr|palliative|end.of.life/.test(sc)) {
        return true;
      }
      return false;
    }

    /* ---------- Chat avatar mount ---------- */

    function mountChatAvatar() {
      if (chatAvatar && !document.contains(chatAvatar)) chatAvatar = null;
      if (chatAvatar) return;

      var chat = document.querySelector('.patient-chat');
      if (!chat) return;
      var header = chat.querySelector('.patient-chat-header');
      if (!header) return;
      if (!window.PatientAvatar) return;

      // Already mounted by previous run?
      var existing = header.querySelector('.pa-avatar');
      if (existing) {
        chatAvatar = existing;
        return;
      }

      var st = getCurrentStation();
      var patient = st && st.patient;
      var variant = window.PatientAvatar.pickVariant(patient);

      chatAvatar = window.PatientAvatar.create({
        size: 48,
        variant: variant,
        label: 'Patient avatar — click to hear patient'
      });
      chatAvatar.classList.add('chat-avatar');
      chatAvatar.style.cursor = 'pointer';
      chatAvatar.setAttribute('tabindex', '0');
      chatAvatar.setAttribute('role', 'button');
      chatAvatar.setAttribute('aria-label', 'Hear the patient speak');
      chatAvatar.title = 'Click to hear the patient';

      chatAvatar.addEventListener('click', speakLastPatient);
      chatAvatar.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          speakLastPatient();
        }
      });

      // Restructure header to accommodate avatar + text + toggle
      var titleEl = header.querySelector('.patient-chat-title');
      var subtitleEl = header.querySelector('.patient-chat-subtitle');

      var textWrap = document.createElement('div');
      textWrap.className = 'patient-chat-header-text';
      if (titleEl) textWrap.appendChild(titleEl);
      if (subtitleEl) textWrap.appendChild(subtitleEl);

      header.innerHTML = '';
      header.appendChild(chatAvatar);
      header.appendChild(textWrap);

      // Auto-speak toggle
      var toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'chat-autospeak-btn' + (autoSpeak ? ' is-on' : '');
      toggleBtn.setAttribute('aria-pressed', String(autoSpeak));
      toggleBtn.title = autoSpeak ? 'Auto-speak: ON' : 'Auto-speak: OFF';
      toggleBtn.setAttribute('aria-label', autoSpeak ? 'Turn off auto-speak' : 'Turn on auto-speak');
      toggleBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
          '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' +
          '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>' +
        '</svg>';

      toggleBtn.addEventListener('click', function () {
        autoSpeak = !autoSpeak;
        try { localStorage.setItem(AUTO_SPEAK_KEY, autoSpeak ? '1' : '0'); } catch (e) {}
        toggleBtn.classList.toggle('is-on', autoSpeak);
        toggleBtn.setAttribute('aria-pressed', String(autoSpeak));
        toggleBtn.title = autoSpeak ? 'Auto-speak: ON' : 'Auto-speak: OFF';
        toggleBtn.setAttribute('aria-label', autoSpeak ? 'Turn off auto-speak' : 'Turn on auto-speak');
        if (!autoSpeak) stopSpeaking();
        console.info('[PatientAvatar] Auto-speak:', autoSpeak ? 'ON' : 'OFF');
      });

      header.appendChild(toggleBtn);
      header.classList.add('has-avatar');
    }

    function speakLastPatient() {
      if (!lastPatientText) {
        var bubbles = document.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble');
        if (bubbles.length) {
          lastPatientText = bubbles[bubbles.length - 1].textContent || '';
        }
      }
      if (!lastPatientText) {
        if (window.PatientAvatar && chatAvatar) window.PatientAvatar.pulse(chatAvatar);
        return;
      }
      speak(lastPatientText, { avatarEl: chatAvatar, patient: getCurrentPatient() });
    }

    /* ---------- Watch new chat messages ---------- */

    function setupChatObserver() {
      var box = document.getElementById('patientChatMessages');
      if (!box) return;
      if (chatObserver) {
        try { chatObserver.disconnect(); } catch (e) {}
      }

      lastPatientCount = box.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble').length;

      chatObserver = new MutationObserver(function () {
        if (!chatAvatar) return;
        var bubbles = box.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble');
        if (bubbles.length > lastPatientCount) {
          var newest = bubbles[bubbles.length - 1];
          var text = newest.textContent || '';
          lastPatientText = text;

          var pExpr = detectPatientExpression(text);
          if (pExpr && window.PatientAvatar) {
            window.PatientAvatar.setExpression(chatAvatar, pExpr);
          }

          if (window.PatientAvatar) {
            window.PatientAvatar.pulse(chatAvatar);
            if (autoSpeak) {
              speak(text, { avatarEl: chatAvatar, patient: getCurrentPatient() });
            } else {
              window.PatientAvatar.setSpeaking(chatAvatar, true);
              setTimeout(function () {
                if (chatAvatar) window.PatientAvatar.setSpeaking(chatAvatar, false);
              }, 900);
            }
          }
        }
        lastPatientCount = bubbles.length;
      });

      chatObserver.observe(box, { childList: true, subtree: true });
    }

    /* ---------- Watch user input for expression ---------- */

    function setupUserMessageWatcher() {
      var form = document.getElementById('patientChatForm');
      if (!form) return;
      if (form.__paWatcher) return;
      form.__paWatcher = true;

      form.addEventListener('submit', function () {
        var input = document.getElementById('patientChatInput');
        var text = input ? input.value : '';
        if (text && chatAvatar && window.PatientAvatar) {
          var expr = detectUserExpression(text);
          if (expr) {
            window.PatientAvatar.setExpression(chatAvatar, expr);
          }
        }
      }, true);
    }

    /* ---------- Communication station preview row ---------- */

    function mountPreviewRow() {
      if (previewAvatar && !document.contains(previewAvatar)) previewAvatar = null;
      var station = getCurrentStation();
      if (!station) return;
      if (!isCommunicationStation(station)) return;
      if (!window.PatientAvatar) return;

      var body = document.querySelector('.station-body');
      if (!body) return;
      if (body.querySelector('.patient-preview-row')) {
        if (!previewAvatar) {
          var ex = body.querySelector('.patient-preview-row .pa-avatar');
          if (ex) previewAvatar = ex;
        }
        return;
      }

      var patient = station.patient || {};
      var variant = window.PatientAvatar.pickVariant(patient);

      previewAvatar = window.PatientAvatar.create({
        size: 80,
        variant: variant,
        label: 'Patient preview'
      });

      var row = document.createElement('div');
      row.className = 'patient-preview-row';

      var avatarWrap = document.createElement('div');
      avatarWrap.className = 'patient-preview-avatar';
      avatarWrap.appendChild(previewAvatar);

      var name = patient.Name || patient.name || 'the patient';
      var age = patient.Age || patient.age || '';
      var sex = patient.Sex || patient.sex || '';
      var parts = [name];
      if (age) parts.push(String(age));
      if (sex) parts.push(String(sex));

      var info = document.createElement('div');
      info.className = 'patient-preview-info';

      var labelEl = document.createElement('span');
      labelEl.className = 'patient-preview-label';
      labelEl.textContent = 'Meet your patient';

      var nameEl = document.createElement('span');
      nameEl.className = 'patient-preview-name';
      nameEl.textContent = parts.join(' \u00B7 ');

      var complaint = patient['Presenting Complaint'] || patient.presentingComplaint || '';
      var complaintEl = document.createElement('span');
      complaintEl.className = 'patient-preview-complaint';
      complaintEl.textContent = complaint;

      info.appendChild(labelEl);
      info.appendChild(nameEl);
      if (complaint) info.appendChild(complaintEl);

      var playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'patient-preview-play';
      playBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">' +
          '<polygon points="5 3 19 12 5 21 5 3"/>' +
        '</svg>' +
        '<span>Hear intro</span>';

      playBtn.addEventListener('click', function () {
        var intro = 'Hi, I\'m ' + name + '.';
        if (age) intro += ' I\'m ' + age + ' years old.';
        if (complaint) intro += ' I\'m here because ' + complaint + '.';
        speak(intro, { avatarEl: previewAvatar, patient: patient });
      });

      row.appendChild(avatarWrap);
      row.appendChild(info);
      row.appendChild(playBtn);

      body.insertBefore(row, body.firstChild);
    }

    /* ---------- Station-change cleanup ---------- */

    function resetOnStationChange() {
      var st = getCurrentStation();
      var uid = st ? st._uid : null;
      if (uid === currentStationUid) return;
      currentStationUid = uid;

      stopSpeaking();

      if (chatAvatar && window.PatientAvatar) {
        window.PatientAvatar.setExpression(chatAvatar, 'neutral');
      }

      lastPatientText = '';
      lastPatientCount = 0;

      var oldRow = document.querySelector('.patient-preview-row');
      if (oldRow) oldRow.remove();
      previewAvatar = null;

      if (chatObserver) {
        try { chatObserver.disconnect(); } catch (e) {}
        chatObserver = null;
      }
    }

    /* ---------- Orchestrator ---------- */

    function tryMountAll() {
      if (!isRunningScreen()) return;

      resetOnStationChange();
      mountChatAvatar();
      setupChatObserver();
      setupUserMessageWatcher();
      mountPreviewRow();
    }

    function init() {
      if (!window.PatientAvatar) {
        console.warn('[PatientAvatar] Module not loaded yet — polling until patient-avatar.js loads');
      }
      tryMountAll();
      setInterval(function () {
        if (window.PatientAvatar) tryMountAll();
      }, 500);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') tryMountAll();
      });
      console.info('[PatientAvatar] Avatar integration active (Phase 14.34)');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();

  /* ============================================================
     Phase 14.34b — Avatar failsafe (self-contained)
     Mounts a minimal SVG avatar in the chat header WITHOUT depending
     on patient-avatar.js, patient-avatar.css, or __patientAvatar34.
     - All styles inline so it works even if CSS is missing
     - Click avatar → speaks last patient message (Web Speech)
     - Auto-speak toggle — persisted in localStorage
     - Skips mount if an avatar already exists (main module wins)
     ============================================================ */

  (function __avatarFailsafe() {
    var STORAGE_KEY = 'clinex_autospeak_v1';

    function autoSpeakOn() {
      try { var __v = localStorage.getItem(STORAGE_KEY); if (__v === null) return true; return __v === '1'; } catch (e) { return true; }
    }

    function setAutoSpeak(v) {
      try { localStorage.setItem(STORAGE_KEY, v ? '1' : '0'); } catch (e) {}
    }

    function isRunning() {
      var r = document.getElementById('runningScreen');
      return !!(r && !r.classList.contains('hidden'));
    }

    function buildAvatar() {
      var wrap = document.createElement('div');
      wrap.className = 'pa-avatar expression-neutral chat-avatar';
      wrap.dataset.fallback = '1';

      // Inline styles so it's visible even if patient-avatar.css didn't load
      wrap.style.width = '48px';
      wrap.style.height = '48px';
      wrap.style.borderRadius = '50%';
      wrap.style.overflow = 'hidden';
      wrap.style.background = '#0a1f44';
      wrap.style.boxShadow = '0 4px 12px rgba(6,21,47,0.18), 0 0 0 2px rgba(15,163,163,0.35)';
      wrap.style.flexShrink = '0';
      wrap.style.cursor = 'pointer';
      wrap.style.display = 'inline-flex';
      wrap.style.alignItems = 'center';
      wrap.style.justifyContent = 'center';
      wrap.style.position = 'relative';

      wrap.setAttribute('role', 'button');
      wrap.setAttribute('tabindex', '0');
      wrap.setAttribute('aria-label', 'Hear the patient speak');
      wrap.title = 'Click to hear the patient';

      wrap.innerHTML =
        '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="width:100%;height:100%;display:block">' +
          '<circle cx="50" cy="50" r="50" fill="#0a1f44"/>' +
          '<path d="M18 92 Q30 78 50 76 Q70 78 82 92 L82 100 L18 100 Z" fill="#0a1f44"/>' +
          '<path d="M40 78 L50 88 L60 78" fill="none" stroke="#14b8b8" stroke-width="2" stroke-linecap="round"/>' +
          '<ellipse cx="50" cy="48" rx="26" ry="30" fill="#e8b790"/>' +
          '<path d="M24 42 Q24 16 50 16 Q76 16 76 42 Q76 34 68 30 Q58 24 50 26 Q42 24 32 30 Q24 34 24 42 Z" fill="#2a1f1a"/>' +
          '<circle cx="40" cy="46" r="3" fill="#0a1f44"/>' +
          '<circle cx="60" cy="46" r="3" fill="#0a1f44"/>' +
          '<path d="M34 37 Q40 35 44 37" fill="none" stroke="#2a1f1a" stroke-width="1.8" stroke-linecap="round"/>' +
          '<path d="M56 37 Q60 35 66 37" fill="none" stroke="#2a1f1a" stroke-width="1.8" stroke-linecap="round"/>' +
          '<path d="M49 50 Q50 56 52 56" fill="none" stroke="rgba(0,0,0,0.2)" stroke-width="1.2" stroke-linecap="round"/>' +
          '<path d="M43 63 Q50 66 57 63" fill="none" stroke="#2a1f1a" stroke-width="2" stroke-linecap="round"/>' +
        '</svg>';

      wrap.addEventListener('click', function () { speakLast(); });
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          speakLast();
        }
      });

      return wrap;
    }

    function pickVoice() {
      try {
        var voices = window.speechSynthesis.getVoices() || [];
        if (!voices.length) return null;
        var lang = (navigator.language || 'en-US').toLowerCase().split('-')[0];
        for (var i = 0; i < voices.length; i++) {
          if (voices[i].lang && voices[i].lang.toLowerCase().indexOf(lang) === 0) return voices[i];
        }
        return voices[0];
      } catch (e) { return null; }
    }

    function speakText(text) {
      if (!text) return;
      if (typeof window.speechSynthesis === 'undefined' ||
          typeof window.SpeechSynthesisUtterance === 'undefined') {
        console.info('[AvatarFailsafe] TTS not supported in this browser');
        return;
      }
      try { window.speechSynthesis.cancel(); } catch (e) {}
      var utt = new window.SpeechSynthesisUtterance(String(text));
      utt.rate = 0.95;
      var v = pickVoice();
      if (v) { utt.voice = v; utt.lang = v.lang; }
      else { utt.lang = navigator.language || 'en-US'; }
      try { window.speechSynthesis.speak(utt); } catch (e) {}
    }

    function speakLast() {
      var bubbles = document.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble');
      if (!bubbles.length) {
        console.info('[AvatarFailsafe] No patient message yet — ask a question first');
        return;
      }
      var text = bubbles[bubbles.length - 1].textContent || '';
      speakText(text);
    }

    function mountToggle(header) {
      if (header.querySelector('.chat-autospeak-btn')) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-autospeak-btn' + (autoSpeakOn() ? ' is-on' : '');
      btn.setAttribute('aria-pressed', String(autoSpeakOn()));
      btn.setAttribute('aria-label', autoSpeakOn() ? 'Turn off auto-speak' : 'Turn on auto-speak');
      btn.title = autoSpeakOn() ? 'Auto-speak: ON' : 'Auto-speak: OFF';

      // Inline styles as fallback
      btn.style.width = '34px';
      btn.style.height = '34px';
      btn.style.borderRadius = '50%';
      btn.style.border = '1px solid ' + (autoSpeakOn() ? '#0fa3a3' : '#d5dfeb');
      btn.style.background = autoSpeakOn() ? '#0fa3a3' : '#ffffff';
      btn.style.color = autoSpeakOn() ? '#ffffff' : '#6b7c93';
      btn.style.cursor = 'pointer';
      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.padding = '0';
      btn.style.flexShrink = '0';

      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
          '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' +
          '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>' +
        '</svg>';

      btn.addEventListener('click', function () {
        var next = !autoSpeakOn();
        setAutoSpeak(next);
        btn.classList.toggle('is-on', next);
        btn.setAttribute('aria-pressed', String(next));
        btn.setAttribute('aria-label', next ? 'Turn off auto-speak' : 'Turn on auto-speak');
        btn.title = next ? 'Auto-speak: ON' : 'Auto-speak: OFF';
        btn.style.background = next ? '#0fa3a3' : '#ffffff';
        btn.style.color = next ? '#ffffff' : '#6b7c93';
        btn.style.borderColor = next ? '#0fa3a3' : '#d5dfeb';
        if (!next) {
          try { window.speechSynthesis.cancel(); } catch (e) {}
        }
        console.info('[AvatarFailsafe] Auto-speak:', next ? 'ON' : 'OFF');
      });

      header.appendChild(btn);
    }

    function setupAutoSpeakObserver() {
      var box = document.getElementById('patientChatMessages');
      if (!box) return;
      if (box.__failsafeObserver) return;
      box.__failsafeObserver = true;

      var lastCount = box.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble').length;

      var obs = new MutationObserver(function () {
        var bubbles = box.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble');
        if (bubbles.length > lastCount) {
          var text = (bubbles[bubbles.length - 1].textContent || '');
          if (autoSpeakOn()) {
            speakText(text);
          }
        }
        lastCount = bubbles.length;
      });

      obs.observe(box, { childList: true, subtree: true });
    }

    function tryMount() {
      if (!isRunning()) return;
      var header = document.querySelector('.patient-chat-header');
      if (!header) return;

      // Main module may have already mounted a full avatar — adopt it
      if (header.querySelector('.pa-avatar')) {
        if (!header.querySelector('.chat-autospeak-btn')) {
          mountToggle(header);
        }
        setupAutoSpeakObserver();
        return;
      }

      // Mount our inline avatar
      var avatar = buildAvatar();

      // Restructure header — wrap title + subtitle
      var titleEl = header.querySelector('.patient-chat-title');
      var subtitleEl = header.querySelector('.patient-chat-subtitle');
      if (titleEl && !header.querySelector('.patient-chat-header-text')) {
        var textWrap = document.createElement('div');
        textWrap.className = 'patient-chat-header-text';
        textWrap.style.flex = '1 1 auto';
        textWrap.style.minWidth = '0';
        if (titleEl) textWrap.appendChild(titleEl);
        if (subtitleEl) textWrap.appendChild(subtitleEl);
        header.appendChild(textWrap);
      }

      header.insertBefore(avatar, header.firstChild);
      header.classList.add('has-avatar');

      // Ensure flex layout even without CSS
      header.style.display = 'flex';
      header.style.alignItems = 'center';
      header.style.gap = '12px';

      mountToggle(header);
      setupAutoSpeakObserver();

      console.info('[AvatarFailsafe] Inline avatar mounted (Phase 14.34b)');
    }

    function debug() {
      var header = document.querySelector('.patient-chat-header');
      var avatar = header && header.querySelector('.pa-avatar');
      return {
        installed: true,
        paModule: !!window.PatientAvatar,
        headerExists: !!header,
        avatarExists: !!avatar,
        avatarIsFallback: avatar ? avatar.dataset.fallback === '1' : false,
        avatarSize: avatar ? avatar.getBoundingClientRect().width + 'x' + avatar.getBoundingClientRect().height : 'none',
        toggleExists: !!(header && header.querySelector('.chat-autospeak-btn')),
        autoSpeak: localStorage.getItem(STORAGE_KEY),
        runningVisible: isRunning()
      };
    }
    window.__avatarDebug = debug;

    tryMount();
    setInterval(tryMount, 500);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') tryMount();
    });

    console.info('[AvatarFailsafe] Installed (Phase 14.34b)');
  })();

  /* ============================================================
     Phase 14.34c — AutoSpeak Manager
     - Global setter: window.__setAutoSpeak(true|false)
     - Primes browser TTS on the first user gesture (needed on iOS)
     - Dispatches + listens for clinex:autospeak event so both
       toggle buttons stay in sync
     - Reads fresh localStorage each time
     ============================================================ */

  (function __autoSpeakManager() {
    var KEY = 'clinex_autospeak_v1';

    /* ---------- TTS prime on first gesture ---------- */

    var primed = false;
    function primeTTS() {
      if (primed) return;
      primed = true;
      try {
        if (typeof window.speechSynthesis !== 'undefined' &&
            typeof window.SpeechSynthesisUtterance !== 'undefined') {
          var u = new window.SpeechSynthesisUtterance(' ');
          u.volume = 0;
          window.speechSynthesis.speak(u);
          console.info('[AutoSpeak] TTS primed via user gesture');
        }
      } catch (e) {}
    }
    document.addEventListener('click', primeTTS, { once: true, capture: true });
    document.addEventListener('keydown', primeTTS, { once: true, capture: true });
    document.addEventListener('touchstart', primeTTS, { once: true, capture: true });

    /* ---------- Fresh localStorage read (default ON) ---------- */

    function currentOn() {
      try {
        var v = localStorage.getItem(KEY);
        if (v === null) return true;
        return v === '1';
      } catch (e) { return true; }
    }

    /* ---------- Global setter ---------- */

    window.__setAutoSpeak = function (on) {
      var isOn = !!on;
      try { localStorage.setItem(KEY, isOn ? '1' : '0'); } catch (e) {}
      window.dispatchEvent(new CustomEvent('clinex:autospeak', { detail: { on: isOn } }));
      if (!isOn) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      console.info('[AutoSpeak] Set to:', isOn ? 'ON' : 'OFF');
      return isOn;
    };

    window.__getAutoSpeak = function () {
      return currentOn();
    };

    /* ---------- Sync toggles after any toggle click ---------- */

    document.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest('.chat-autospeak-btn')) return;
      // Defer — the module's own click handler updates localStorage first
      setTimeout(function () {
        var isOn = currentOn();
        window.dispatchEvent(new CustomEvent('clinex:autospeak', { detail: { on: isOn } }));
      }, 60);
    }, false);

    /* ---------- Update every toggle when the event fires ---------- */

    window.addEventListener('clinex:autospeak', function (e) {
      var isOn = !!(e.detail && e.detail.on);
      var btns = document.querySelectorAll('.chat-autospeak-btn');
      btns.forEach(function (btn) {
        btn.classList.toggle('is-on', isOn);
        btn.setAttribute('aria-pressed', String(isOn));
        btn.setAttribute('aria-label', isOn ? 'Turn off auto-speak' : 'Turn on auto-speak');
        btn.title = isOn ? 'Auto-speak: ON' : 'Auto-speak: OFF';
        if (btn.style) {
          btn.style.background = isOn ? '#0fa3a3' : '#ffffff';
          btn.style.color = isOn ? '#ffffff' : '#6b7c93';
          btn.style.borderColor = isOn ? '#0fa3a3' : '#d5dfeb';
        }
      });
    });

    /* ---------- Console reminder ---------- */

    var stateMsg = currentOn() ? 'ON' : 'OFF';
    console.info('[AutoSpeak] Manager active. Default: ON. Current:', stateMsg);
    console.info('[AutoSpeak] Force on/off: window.__setAutoSpeak(true|false)');
    if (!currentOn()) {
      console.info('[AutoSpeak] Currently OFF because localStorage has "0". Run window.__setAutoSpeak(true) or click the speaker toggle to turn it on.');
    }
  })();

  /* ============================================================
     Phase 14.35 — Frontend gesture stripper for patient replies
     Runs on: display insert · TTS speak · auto-speak trigger
     Keeps only the words the patient actually says.
     ============================================================ */

  (function __stripPatientText35() {
    function stripStageDirections(input) {
      if (typeof input !== 'string') return '';
      var s = input;

      // Parenthetical: (smiling), (I laugh), (quietly)
      s = s.replace(/\([^)]{1,120}\)/g, ' ');

      // Bracketed: [nods], [sighs], [takes a deep breath]
      s = s.replace(/\[[^\]]{1,120}\]/g, ' ');

      // Asterisk actions: *frowns*, *leans forward*
      s = s.replace(/\*[^*]{1,80}\*/g, ' ');

      // Scripted prefixes: "Patient:", "James:", "The patient:"
      s = s.replace(/^\s*(?:Patient|P|The patient|[A-Z][a-zA-Z]{2,20})\s*:\s*/gm, '');

      // Double-asterisk bold (keep content)
      s = s.replace(/\*\*([^*]+)\*\*/g, '$1');

      // Outer quotes
      s = s.replace(/^\s*["'\u201c\u2018]+|["'\u201d\u2019]+\s*$/g, '');

      // Collapse whitespace
      s = s.replace(/\s+/g, ' ').trim();

      return s;
    }

    window.__stripPatientText = stripStageDirections;

    /* ---------- Patch existing DOM replies on load ---------- */

    function cleanExistingBubbles() {
      var bubbles = document.querySelectorAll('.patient-chat-msg.is-patient .patient-chat-bubble');
      bubbles.forEach(function (b) {
        var original = b.textContent || '';
        var cleaned = stripStageDirections(original);
        if (cleaned && cleaned !== original) {
          b.textContent = cleaned;
          b.dataset.cleaned = '1';
        }
      });
    }

    /* ---------- Watch for new patient bubbles ---------- */

    function startObserver() {
      var box = document.getElementById('patientChatMessages');
      if (!box) return;
      if (box.__stripObserver35) return;
      box.__stripObserver35 = true;

      var obs = new MutationObserver(function () {
        cleanExistingBubbles();
      });

      obs.observe(box, { childList: true, subtree: true });
      cleanExistingBubbles();
    }

    /* ---------- Also strip before TTS speaks (belt and suspenders) ---------- */

    function patchSpeechSynthesis() {
      if (typeof window.SpeechSynthesisUtterance === 'undefined') return;
      if (window.SpeechSynthesisUtterance.__stripPatched) return;
      var Orig = window.SpeechSynthesisUtterance;
      var Wrapped = function (text) {
        var cleaned = stripStageDirections(String(text || ''));
        return new Orig(cleaned);
      };
      // Preserve prototype methods by delegating to Orig
      Wrapped.prototype = Orig.prototype;
      try { window.SpeechSynthesisUtterance = Wrapped; } catch (e) {}
      window.SpeechSynthesisUtterance.__stripPatched = true;
    }

    /* ---------- Init ---------- */

    function init() {
      cleanExistingBubbles();
      startObserver();
      patchSpeechSynthesis();
      setInterval(function () {
        cleanExistingBubbles();
        startObserver();
      }, 1200);
      console.info('[Exam] Patient reply stripper active (Phase 14.35)');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();

  /* ============================================================
     Phase 14.36 — Certificate PDF preview modal
     - Injects a "Preview PDF" button into the certificate-result
       block (next to Download + Verify buttons)
     - Clicking opens a modal with the PDF in an iframe
     - Uses /api/certificates/:certId/preview (inline disposition)
     - Backdrop click / X / Escape close the modal
     - Reuses the existing certId — no duplicate certificate created
     ============================================================ */

  (function __certPreview36() {
    var modalEl = null;
    var currentCertId = null;
    var previousFocus = null;

    /* ---------- Build modal shell ---------- */

    function ensureModal() {
      if (modalEl) return modalEl;

      modalEl = document.createElement('div');
      modalEl.className = 'modal preview-pdf-modal';
      modalEl.id = 'certPreviewModal';
      modalEl.hidden = true;
      modalEl.setAttribute('role', 'dialog');
      modalEl.setAttribute('aria-modal', 'true');
      modalEl.setAttribute('aria-labelledby', 'certPreviewTitle');
      modalEl.innerHTML =
        '<div class="modal-backdrop" data-cert-preview-close></div>' +
        '<div class="modal-panel modal-panel-wide">' +
          '<div class="cert-preview-header">' +
            '<div class="cert-preview-header-info">' +
              '<div class="cert-preview-header-title" id="certPreviewTitle">Certificate Preview</div>' +
              '<div class="cert-preview-header-id">ID: <strong id="certPreviewId">—</strong></div>' +
            '</div>' +
            '<button type="button" class="cert-preview-close" aria-label="Close preview" data-cert-preview-close>' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<line x1="18" y1="6" x2="6" y2="18"/>' +
                '<line x1="6" y1="6" x2="18" y2="18"/>' +
              '</svg>' +
            '</button>' +
          '</div>' +
          '<div class="cert-preview-frame-wrap">' +
            '<iframe class="cert-preview-frame" id="certPreviewFrame" title="Certificate PDF preview"></iframe>' +
            '<div class="cert-preview-loading" id="certPreviewLoading">' +
              '<div class="cert-preview-loading-spinner" aria-hidden="true"></div>' +
              '<span>Loading PDF\u2026</span>' +
            '</div>' +
            '<div class="cert-preview-error" id="certPreviewError" hidden>' +
              '<span id="certPreviewErrorText">Could not load preview.</span>' +
            '</div>' +
          '</div>' +
          '<div class="cert-preview-footer">' +
            '<button type="button" class="btn btn-outline-dark" data-cert-preview-close>Close</button>' +
            '<a id="certPreviewDownloadLink" class="btn btn-primary" download>Download PDF</a>' +
            '<a id="certPreviewVerifyLink" class="btn btn-outline-dark" target="_blank" rel="noopener">Verify Online</a>' +
          '</div>' +
        '</div>';

      document.body.appendChild(modalEl);

      modalEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-cert-preview-close]')) {
          closeModal();
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modalEl && !modalEl.hidden) {
          closeModal();
        }
      });

      return modalEl;
    }

    /* ---------- Open / close ---------- */

    function openModal(certId, downloadUrl, verifyUrl) {
      ensureModal();
      currentCertId = certId;
      previousFocus = document.activeElement;

      var idEl = document.getElementById('certPreviewId');
      var frame = document.getElementById('certPreviewFrame');
      var loading = document.getElementById('certPreviewLoading');
      var errorEl = document.getElementById('certPreviewError');
      var errorText = document.getElementById('certPreviewErrorText');
      var dl = document.getElementById('certPreviewDownloadLink');
      var vl = document.getElementById('certPreviewVerifyLink');

      if (idEl) idEl.textContent = certId || '—';
      if (dl) dl.href = downloadUrl || ('/api/certificates/' + encodeURIComponent(certId) + '/download');
      if (vl) vl.href = verifyUrl || ('/verify?slug=' + encodeURIComponent(certId));

      if (loading) loading.hidden = false;
      if (errorEl) errorEl.hidden = true;

      modalEl.hidden = false;

      // Load the preview PDF via the inline route
      var previewUrl = '/api/certificates/' + encodeURIComponent(certId) + '/preview';
      if (frame) {
        frame.onload = function () {
          if (loading) loading.hidden = true;
        };
        frame.src = previewUrl;
      }

      // Error detection — after 8s if the PDF hasn't loaded, or on error event
      setTimeout(function () {
        try {
          // If loading indicator is still visible and iframe has no content → error
          if (loading && !loading.hidden) {
            loading.hidden = true;
            if (errorEl) errorEl.hidden = false;
            if (errorText) errorText.textContent = 'Preview is taking too long. Try downloading instead.';
          }
        } catch (_) {}
      }, 8000);

      // Focus the close button for accessibility
      setTimeout(function () {
        var closeBtn = modalEl.querySelector('.cert-preview-close');
        if (closeBtn) try { closeBtn.focus(); } catch (_) {}
      }, 80);
    }

    function closeModal() {
      if (!modalEl || modalEl.hidden) return;
      modalEl.hidden = true;
      var frame = document.getElementById('certPreviewFrame');
      if (frame) {
        // Clear iframe src to stop the PDF from staying in memory
        try { frame.src = 'about:blank'; } catch (_) {}
      }
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus(); } catch (_) {}
      }
      previousFocus = null;
      currentCertId = null;
    }

    /* ---------- Inject "Preview PDF" button into certificate-result ---------- */

    function injectPreviewButton() {
      var resultEl = document.getElementById('certificateResult');
      if (!resultEl || resultEl.hidden) return;

      var actionsEl = resultEl.querySelector('.certificate-actions');
      if (!actionsEl) return;

      if (actionsEl.querySelector('#certificatePreviewBtn')) return;

      var certIdEl = document.getElementById('certificateIdDisplay');
      var certId = certIdEl ? certIdEl.textContent.trim() : '';
      if (!certId || certId === '—') return;

      var dlLink = document.getElementById('certificateDownloadLink');
      var vlLink = document.getElementById('certificateVerifyLink');
      var downloadUrl = dlLink ? dlLink.href : null;
      var verifyUrl = vlLink ? vlLink.href : null;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'certificatePreviewBtn';
      btn.className = 'certificate-preview-btn';
      btn.setAttribute('aria-label', 'Preview certificate as PDF');
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>' +
          '<circle cx="12" cy="12" r="3"/>' +
        '</svg>' +
        '<span>Preview PDF</span>';

      btn.addEventListener('click', function () {
        openModal(certId, downloadUrl, verifyUrl);
      });

      // Insert before the "Download PDF" button so order is Preview | Download | Verify
      var dlBtn = actionsEl.querySelector('#certificateDownloadLink');
      if (dlBtn && dlBtn.parentNode === actionsEl) {
        actionsEl.insertBefore(btn, dlBtn);
      } else {
        actionsEl.insertBefore(btn, actionsEl.firstChild);
      }
    }

    /* ---------- Watch for certificateResult to appear ---------- */

    function watchResult() {
      injectPreviewButton();
    }

    /* ---------- Init ---------- */

    function init() {
      watchResult();
      setInterval(watchResult, 800);

      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') watchResult();
      });

      console.info('[Exam] Certificate preview ready (Phase 14.36)');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();
})();









































