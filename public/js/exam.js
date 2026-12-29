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
})();



























