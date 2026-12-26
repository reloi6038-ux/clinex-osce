'use strict';

(function () {
  const $ = (sel) => document.querySelector(sel);
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug');

  function showState(id) {
    ['verifyLoading', 'verifyNotFound', 'verifyValid'].forEach((stateId) => {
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
      return String(iso || '—');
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
        'This certificate has been verified <strong>' + n + '</strong> time' + (n === 1 ? '' : 's') + '.';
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

  async function init() {
    if (!slug) {
      renderInvalid();
      return;
    }

    try {
      const response = await fetch('/api/certificates/verify/' + encodeURIComponent(slug), {
        headers: { Accept: 'application/json' }
      });
      const body = await response.json();

      if (body && body.success && body.data && body.data.valid && body.data.certificate) {
        renderValid(body.data);
      } else {
        renderInvalid();
      }
    } catch (err) {
      console.error('[Verify] Request failed:', err.message);
      renderInvalid();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
