'use strict';

(function () {
  var $ = function (sel) { return document.querySelector(sel); };
  var params = new URLSearchParams(window.location.search);
  var initialIdentifier = params.get('slug');

  var STATES = ['verifyLoading', 'verifyNotFound', 'verifyValid', 'verifyForm'];

  function showState(id) {
    STATES.forEach(function (stateId) {
      var el = document.getElementById(stateId);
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
    var c = data.certificate;
    $('#verifyRecipient').textContent = c.recipientName;
    $('#verifySpecialty').textContent = c.specialty;
    $('#verifyScore').textContent = c.overallScore + '%';
    $('#verifyGrade').textContent = c.overallGrade;
    $('#verifyStations').textContent = String(c.stationCount || 0);
    $('#verifyIssuedAt').textContent = formatDate(c.issuedAt);
    $('#verifyCertId').textContent = c.certificateId;

    var countEl = $('#verifyCount');
    if (countEl) {
      var n = c.verificationCount || 1;
      countEl.innerHTML =
        'This certificate has been verified <strong>' + n + '</strong> time' +
        (n === 1 ? '' : 's') + '.';
    }

    var dl = $('#verifyDownloadLink');
    if (dl) {
      dl.href = '/api/certificates/' + encodeURIComponent(c.certificateId) + '/download';
    }

    showState('verifyValid');
  }

  function renderInvalid() {
    showState('verifyNotFound');
  }

  function showForm(prefill) {
    var input = document.getElementById('verifyFormInput');
    if (input) {
      if (prefill) input.value = prefill;
      input.focus();
      try { input.select(); } catch (_) {}
    }
    showState('verifyForm');
  }

  async function lookUp(identifier) {
    var trimmed = String(identifier || '').trim();
    if (!trimmed) {
      showForm();
      return;
    }

    showState('verifyLoading');
    try {
      var response = await fetch(
        '/api/certificates/verify/' + encodeURIComponent(trimmed),
        { headers: { Accept: 'application/json' } }
      );
      var body = await response.json();
      if (body && body.success && body.data && body.data.valid && body.data.certificate) {
        renderValid(body.data);
        try {
          var url = new URL(window.location.href);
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
    var form = document.getElementById('verifyFormForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = document.getElementById('verifyFormInput');
      if (!input) return;
      var value = input.value.trim();
      if (!value) {
        input.focus();
        return;
      }
      lookUp(value);
    });
  }

  function bindNavigationButtons() {
    var anotherBtn = document.getElementById('verifyAnotherBtn');
    if (anotherBtn) {
      anotherBtn.addEventListener('click', function () {
        try {
          var url = new URL(window.location.href);
          url.searchParams.delete('slug');
          window.history.replaceState(null, '', url.toString());
        } catch (_) {}
        showForm();
      });
    }

    var tryAgainBtn = document.getElementById('verifyTryAgainBtn');
    if (tryAgainBtn) {
      tryAgainBtn.addEventListener('click', function () {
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
      var response = await fetch(
        '/api/certificates/verify/' + encodeURIComponent(initialIdentifier),
        { headers: { Accept: 'application/json' } }
      );
      var body = await response.json();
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
