'use strict';

(function () {
  var VARIANTS = {
    neutral: { skin: '#e8b790', hair: '#2a1f1a' },
    female:  { skin: '#f0c9a8', hair: '#3b2a23' },
    male:    { skin: '#dba179', hair: '#1f1510' },
    child:   { skin: '#f2caa9', hair: '#4a3226' }
  };

  var uidCounter = 0;

  function pickVariant(patient) {
    if (!patient) return 'neutral';
    var age = String(patient.Age || patient.age || '');
    var sex = String(patient.Sex || patient.sex || '').toLowerCase();
    var years = parseInt(age, 10);
    if (!isNaN(years) && years < 16) return 'child';
    if (sex.indexOf('f') === 0) return 'female';
    if (sex.indexOf('m') === 0) return 'male';
    return 'neutral';
  }

  function create(opts) {
    opts = opts || {};
    var size = opts.size || 64;
    var variant = opts.variant || 'neutral';
    var uid = 'pa-' + (++uidCounter);
    var colors = VARIANTS[variant] || VARIANTS.neutral;

    var wrap = document.createElement('div');
    wrap.className = 'pa-avatar expression-neutral';
    wrap.dataset.variant = variant;
    wrap.style.width = size + 'px';
    wrap.style.height = size + 'px';
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', opts.label || 'Patient portrait');

    wrap.innerHTML =
      '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<defs>' +
          '<radialGradient id="' + uid + '-bg" cx="35%" cy="30%" r="70%">' +
            '<stop offset="0%" stop-color="rgba(15,163,163,0.4)"/>' +
            '<stop offset="100%" stop-color="rgba(10,31,68,0.6)"/>' +
          '</radialGradient>' +
        '</defs>' +
        '<circle class="pa-bg" cx="50" cy="50" r="50" fill="url(#' + uid + '-bg)"/>' +
        '<g class="pa-body">' +
          '<path class="pa-shoulders" d="M18 92 Q30 78 50 76 Q70 78 82 92 L82 100 L18 100 Z" fill="#0a1f44"/>' +
          '<path class="pa-collar" d="M40 78 L50 88 L60 78" fill="none" stroke="#14b8b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</g>' +
        '<g class="pa-head">' +
          '<ellipse class="pa-face" cx="50" cy="48" rx="26" ry="30" fill="' + colors.skin + '"/>' +
          '<path class="pa-hair" d="M24 42 Q24 16 50 16 Q76 16 76 42 Q76 34 68 30 Q58 24 50 26 Q42 24 32 30 Q24 34 24 42 Z" fill="' + colors.hair + '"/>' +
          '<g class="pa-eyes">' +
            '<ellipse class="pa-eye pa-eye-l" cx="40" cy="46" rx="3" ry="4" fill="#0a1f44"/>' +
            '<ellipse class="pa-eye pa-eye-r" cx="60" cy="46" rx="3" ry="4" fill="#0a1f44"/>' +
            '<circle class="pa-pupil pa-pupil-l" cx="40" cy="46" r="1" fill="#ffffff"/>' +
            '<circle class="pa-pupil pa-pupil-r" cx="60" cy="46" r="1" fill="#ffffff"/>' +
          '</g>' +
          '<g class="pa-brows">' +
            '<path class="pa-brow pa-brow-l" d="M34 37 Q40 35 44 37" fill="none" stroke="' + colors.hair + '" stroke-width="1.8" stroke-linecap="round"/>' +
            '<path class="pa-brow pa-brow-r" d="M56 37 Q60 35 66 37" fill="none" stroke="' + colors.hair + '" stroke-width="1.8" stroke-linecap="round"/>' +
          '</g>' +
          '<path class="pa-nose" d="M49 50 Q50 56 52 56" fill="none" stroke="rgba(0,0,0,0.2)" stroke-width="1.2" stroke-linecap="round"/>' +
          '<g class="pa-mouth-wrap">' +
            '<path class="pa-mouth" d="M43 63 Q50 66 57 63" fill="none" stroke="' + colors.hair + '" stroke-width="2" stroke-linecap="round"/>' +
            '<ellipse class="pa-mouth-open" cx="50" cy="64" rx="5" ry="3" fill="' + colors.hair + '"/>' +
          '</g>' +
          '<circle class="pa-blush pa-blush-l" cx="32" cy="56" r="3" fill="rgba(220,80,80,0.15)"/>' +
          '<circle class="pa-blush pa-blush-r" cx="68" cy="56" r="3" fill="rgba(220,80,80,0.15)"/>' +
        '</g>' +
      '</svg>';

    return wrap;
  }

  function setExpression(el, expr) {
    if (!el) return;
    el.classList.remove('expression-neutral', 'expression-concerned', 'expression-relieved');
    el.classList.add('expression-' + (expr || 'neutral'));
  }

  function setSpeaking(el, on) {
    if (!el) return;
    el.classList.toggle('is-speaking', !!on);
  }

  function pulse(el) {
    if (!el) return;
    el.classList.remove('pa-pulse');
    void el.offsetWidth;
    el.classList.add('pa-pulse');
    setTimeout(function () { el.classList.remove('pa-pulse'); }, 800);
  }

  window.PatientAvatar = {
    create: create,
    setExpression: setExpression,
    setSpeaking: setSpeaking,
    pulse: pulse,
    pickVariant: pickVariant
  };

  console.info('[PatientAvatar] Module ready (Phase 14.34)');
})();
