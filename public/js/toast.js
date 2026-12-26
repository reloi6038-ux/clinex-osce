/**
 * ClinEx OSCE — Toasts (Phase 9)
 */
(function (global) {
  'use strict';

  var CONTAINER_ID = 'toast-container';
  var DEFAULT_DURATION = 4000;
  var MAX_TOASTS = 4;

  function getContainer() {
    var el = document.getElementById(CONTAINER_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = CONTAINER_ID;
      el.className = 'toast-container';
      el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-atomic', 'false');
      document.body.appendChild(el);
    }
    return el;
  }

  function removeToast(el) {
    if (!el) return;
    el.classList.remove('is-visible');
    el.classList.add('is-leaving');
    setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }, 300);
  }

  function show(message, options) {
    options = options || {};
    var type = options.type || 'info';
    var duration = options.duration === undefined ? DEFAULT_DURATION : options.duration;
    var container = getContainer();

    while (container.children.length >= MAX_TOASTS) {
      removeToast(container.firstChild);
    }

    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    var iconChar = type === 'success' ? '\u2713'
                  : type === 'error' ? '\u2715'
                  : type === 'warning' ? '\u26A0'
                  : '\u2139';

    var icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = iconChar;

    var msg = document.createElement('span');
    msg.className = 'toast-message';
    msg.textContent = message;

    var close = document.createElement('button');
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.innerHTML = '&times;';
    close.addEventListener('click', function () { removeToast(toast); });

    toast.appendChild(icon);
    toast.appendChild(msg);
    toast.appendChild(close);
    container.appendChild(toast);

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        toast.classList.add('is-visible');
      });
    });

    if (duration > 0) {
      setTimeout(function () { removeToast(toast); }, duration);
    }
    return toast;
  }

  global.ClinEx = global.ClinEx || {};
  global.ClinEx.toast = {
    show: show,
    info: function (m, o) { return show(m, Object.assign({}, o, { type: 'info' })); },
    success: function (m, o) { return show(m, Object.assign({}, o, { type: 'success' })); },
    error: function (m, o) { return show(m, Object.assign({}, o, { type: 'error' })); },
    warning: function (m, o) { return show(m, Object.assign({}, o, { type: 'warning' })); },
    dismissAll: function () {
      var c = getContainer();
      while (c.firstChild) removeToast(c.firstChild);
    }
  };
})(typeof window !== 'undefined' ? window : this);
