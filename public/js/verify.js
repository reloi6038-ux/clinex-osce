'use strict';

(function () {
  const $ = (sel) => document.querySelector(sel);
  const params = new URLSearchParams(window.location.search);
  const initialIdentifier = params.get('slug');

  const STATES = ['verifyLoading', 'verifyNotFound', 'verifyValid', 'verifyForm'];

  function showState(id) {
    STATES.forEach((stateId) => {
      const el = document.getElementById(stateId);
      if (el) el.hidden = stateId !== id;
    });
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric'
      });
    } catch (_) {
      return String(iso || '\u2014');
    }
  }

  function renderValid(data) {
    const c = data.certificate;
    $('#verifyRecipient').textContent = c.recipientName;
    $('#verifySpecialty').textContent = c.specialty;
    $('#verifyScore').textContent = c.overallScore + '%';
    $('#verifyGrade').textContent = c.overallGrade;
    $('#verifyStations').textContent = String(c.stationCount || 0);
    $('#verifyIssuedAt').textContent = formatDate(c.issuedAt);
    $('#verifyCertId').textContent = c.certificateId;

    const countEl = $('#verifyCount');
    if (countEl) {
      const n = c.verificationCount || 1;
      countEl.innerHTML =
        'This certificate has been verified <strong>' + n + '</strong> time' +
        (n === 1 ? '' : 's') + '.';
    }

    const dl = $('#verifyDownloadLink');
    if (dl) {
      dl.href = '/api/certificates/' + encodeURIComponent(c.certificateId) + '/download';
    }

    showState('verifyValid');
  }

  function renderInvalid() {
    showState('verifyNotFound');
  }

  function showForm(prefill) {
    const input = document.getElementById('verifyFormInput');
    if (input) {
      if (prefill) input.value = prefill;
      input.focus();
      try { input.select(); } catch (_) {}
    }
    showState('verifyForm');
  }

  async function lookUp(identifier) {
    const trimmed = String(identifier || '').trim();
    if (!trimmed) {
      showForm();
      return;
    }

    showState('verifyLoading');
    try {
      const response = await fetch(
        '/api/certificates/verify/' + encodeURIComponent(trimmed),
        { headers: { Accept: 'application/json' } }
      );
      const body = await response.json();
      if (body && body.success && body.data && body.data.valid && body.data.certificate) {
        renderValid(body.data);
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('slug', trimmed);
          window.history.replaceState(null, '', url.toString());
        } catch (_) {}
      } else {
        renderInvalid();
      }
    } catch (err) {
      console.error('[Verify] Request failed:', err.message);
      renderInvalid();
    }
  }

  function bindForm() {
    const form = document.getElementById('verifyFormForm');
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('verifyFormInput');
      if (!input) return;
      const value = input.value.trim();
      if (!value) {
        input.focus();
        return;
      }
      lookUp(value);
    });
  }

  function bindNavigationButtons() {
    const anotherBtn = document.getElementById('verifyAnotherBtn');
    if (anotherBtn) {
      anotherBtn.addEventListener('click', () => {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('slug');
          window.history.replaceState(null, '', url.toString());
        } catch (_) {}
        showForm();
      });
    }

    const tryAgainBtn = document.getElementById('verifyTryAgainBtn');
    if (tryAgainBtn) {
      tryAgainBtn.addEventListener('click', () => {
        showForm();
      });
    }
  }

  async function init() {
    bindForm();
    bindNavigationButtons();

    if (!initialIdentifier) {
      showForm();
      return;
    }

    showState('verifyLoading');
    try {
      const response = await fetch(
        '/api/certificates/verify/' + encodeURIComponent(initialIdentifier),
        { headers: { Accept: 'application/json' } }
      );
      const body = await response.json();
      if (body && body.success && body.data && body.data.valid && body.data.certificate) {
        renderValid(body.data);
      } else {
        renderInvalid();
      }
    } catch (err) {
      console.error('[Verify] Initial request failed:', err.message);
      renderInvalid();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
