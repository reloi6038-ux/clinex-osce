/**
 * ClinEx OSCE — Storage helpers (Phase 9)
 * Namespaced localStorage wrapper with JSON serialisation and a memory fallback.
 */
(function (global) {
  'use strict';

  var PREFIX = 'clinex-osce:';
  var available = (function () {
    try {
      var k = '__clin_t__';
      global.localStorage.setItem(k, k);
      global.localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  })();

  var memory = {};

  function getRaw(key) {
    if (available) {
      try { return global.localStorage.getItem(PREFIX + key); }
      catch (e) { return null; }
    }
    return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
  }

  function setRaw(key, value) {
    if (available) {
      try { global.localStorage.setItem(PREFIX + key, value); return true; }
      catch (e) { return false; }
    }
    memory[key] = value;
    return true;
  }

  function removeRaw(key) {
    if (available) {
      try { global.localStorage.removeItem(PREFIX + key); return true; }
      catch (e) { return false; }
    }
    delete memory[key];
    return true;
  }

  global.ClinEx = global.ClinEx || {};
  global.ClinEx.storage = {
    available: available,

    get: function (key, fallback) {
      var raw = getRaw(key);
      if (raw === null || raw === undefined) return fallback;
      try { return JSON.parse(raw); }
      catch (e) { return raw; }
    },

    set: function (key, value) {
      var serialised;
      try { serialised = JSON.stringify(value); }
      catch (e) { serialised = String(value); }
      return setRaw(key, serialised);
    },

    remove: function (key) { return removeRaw(key); },

    clear: function () {
      if (available) {
        try {
          var toRemove = [];
          for (var i = 0; i < global.localStorage.length; i += 1) {
            var k = global.localStorage.key(i);
            if (k && k.indexOf(PREFIX) === 0) toRemove.push(k);
          }
          for (var j = 0; j < toRemove.length; j += 1) {
            global.localStorage.removeItem(toRemove[j]);
          }
        } catch (e) { /* ignore */ }
      } else {
        memory = {};
      }
    }
  };
})(typeof window !== 'undefined' ? window : this);
