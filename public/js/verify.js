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

  /* ============================================================
     Phase 14.36 — Preview PDF button on the verify page
     - Injects "Preview PDF" button into verify-actions
     - Opens the same PDF in an iframe modal (reuses /preview route)
     - Uses <dialog>-like modal created inline
     ============================================================ */

  (function __verifyPreview36() {
    var modal = null;
    var lastCertId = null;
    var previousFocus = null;

    function ensureModal() {
      if (modal) return modal;

      modal = document.createElement('div');
      modal.className = 'verify-pdf-modal-overlay';
      modal.id = 'verifyPdfModal';
      modal.hidden = true;
      modal.innerHTML =
        '<div class="verify-pdf-modal" role="dialog" aria-modal="true" aria-labelledby="verifyPdfTitle">' +
          '<div class="cert-preview-header">' +
            '<div class="cert-preview-header-info">' +
              '<div class="cert-preview-header-title" id="verifyPdfTitle">Certificate Preview</div>' +
              '<div class="cert-preview-header-id">ID: <strong id="verifyPdfId">—</strong></div>' +
            '</div>' +
            '<button type="button" class="cert-preview-close" aria-label="Close preview" data-vpdf-close>' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<line x1="18" y1="6" x2="6" y2="18"/>' +
                '<line x1="6" y1="6" x2="18" y2="18"/>' +
              '</svg>' +
            '</button>' +
          '</div>' +
          '<div class="cert-preview-frame-wrap">' +
            '<iframe class="cert-preview-frame" id="verifyPdfFrame" title="Certificate PDF preview"></iframe>' +
          '</div>' +
          '<div class="cert-preview-footer">' +
            '<button type="button" class="btn btn-outline-dark" data-vpdf-close>Close</button>' +
            '<a id="verifyPdfDownload" class="btn btn-primary" download>Download PDF</a>' +
          '</div>' +
        '</div>';

      document.body.appendChild(modal);

      modal.addEventListener('click', function (e) {
        if (e.target.closest('[data-vpdf-close]')) closeModal();
        if (e.target === modal) closeModal();
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
      });

      return modal;
    }

    function openModal(certId) {
      ensureModal();
      lastCertId = certId;
      previousFocus = document.activeElement;

      var idEl = document.getElementById('verifyPdfId');
      var frame = document.getElementById('verifyPdfFrame');
      var dl = document.getElementById('verifyPdfDownload');

      if (idEl) idEl.textContent = certId || '—';
      if (dl) dl.href = '/api/certificates/' + encodeURIComponent(certId) + '/download';
      if (frame) frame.src = '/api/certificates/' + encodeURIComponent(certId) + '/preview';

      modal.hidden = false;
      setTimeout(function () {
        var closeBtn = modal.querySelector('.cert-preview-close');
        if (closeBtn) try { closeBtn.focus(); } catch (_) {}
      }, 80);
    }

    function closeModal() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      var frame = document.getElementById('verifyPdfFrame');
      if (frame) try { frame.src = 'about:blank'; } catch (_) {}
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus(); } catch (_) {}
      }
      previousFocus = null;
    }

    function injectButton() {
      var validEl = document.getElementById('verifyValid');
      if (!validEl || validEl.hidden) return;

      var actions = validEl.querySelector('.verify-actions');
      if (!actions) return;
      if (actions.querySelector('.verify-preview-btn')) return;

      var certIdEl = document.getElementById('verifyCertId');
      var certId = certIdEl ? certIdEl.textContent.trim() : '';
      if (!certId || certId === '—') return;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'verify-preview-btn';
      btn.setAttribute('aria-label', 'Preview certificate PDF');
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>' +
          '<circle cx="12" cy="12" r="3"/>' +
        '</svg>' +
        '<span>Preview PDF</span>';

      btn.addEventListener('click', function () {
        openModal(certId);
      });

      // Insert before the Download link
      var dlLink = actions.querySelector('#verifyDownloadLink');
      if (dlLink && dlLink.parentNode === actions) {
        actions.insertBefore(btn, dlLink);
      } else {
        actions.insertBefore(btn, actions.firstChild);
      }
    }

    function watchValid() {
      injectButton();
    }

    watchValid();
    setInterval(watchValid, 800);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') watchValid();
    });

    console.info('[Verify] Preview PDF ready (Phase 14.36)');
  })();
})();

