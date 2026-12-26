/**
 * ClinEx OSCE — API client (Phase 9)
 * Adds X-Session-Id to every request, captures it from responses, and
 * returns structured errors for non-2xx responses.
 */
(function (global) {
  'use strict';

  var SESSION_KEY = 'session.id';
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function storage() { return global.ClinEx && global.ClinEx.storage; }

  function genId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    var bytes = new Uint8Array(16);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    var h = '';
    for (var j = 0; j < bytes.length; j += 1) h += (bytes[j] + 0x100).toString(16).slice(1);
    return (
      h.slice(0, 8) + '-' +
      h.slice(8, 12) + '-' +
      '4' + h.slice(13, 16) + '-' +
      (((parseInt(h.slice(16, 17), 16) & 0x3) | 0x8)).toString(16) + h.slice(17, 20) + '-' +
      h.slice(20, 32)
    );
  }

  function getSessionId() {
    var s = storage();
    var id = s ? s.get(SESSION_KEY, null) : null;
    if (!id || !UUID_RE.test(id)) {
      id = genId();
      if (s) s.set(SESSION_KEY, id);
    }
    return id;
  }

  function setSessionId(id) {
    var s = storage();
    if (s && id && UUID_RE.test(id)) s.set(SESSION_KEY, id);
  }

  function query(params) {
    var parts = [];
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
      var v = params[k];
      if (v === undefined || v === null) continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    }
    return parts.length ? '?' + parts.join('&') : '';
  }

  function request(method, path, opts) {
    opts = opts || {};
    var url = path + (opts.query ? query(opts.query) : '');
    var headers = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.session !== false) headers['X-Session-Id'] = getSessionId();

    var init = { method: method, headers: headers, credentials: 'omit' };
    if (opts.body !== undefined) {
      init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    }

    return global.fetch(url, init).then(function (res) {
      var rs = res.headers.get('X-Session-Id');
      if (rs) setSessionId(rs);
      return res.text().then(function (text) {
        var parsed;
        try { parsed = text ? JSON.parse(text) : {}; }
        catch (e) { parsed = { raw: text }; }
        if (!res.ok) {
          var err = new Error((parsed && parsed.error) || ('HTTP ' + res.status));
          err.status = res.status;
          err.code = parsed && parsed.code;
          err.details = parsed && parsed.details;
          err.body = parsed;
          throw err;
        }
        return parsed;
      });
    });
  }

  global.ClinEx = global.ClinEx || {};
  global.ClinEx.api = {
    get: function (p, o) { return request('GET', p, o); },
    post: function (p, body, o) { o = o || {}; o.body = body; return request('POST', p, o); },
    patch: function (p, body, o) { o = o || {}; o.body = body; return request('PATCH', p, o); },
    del: function (p, o) { return request('DELETE', p, o); },
    getSessionId: getSessionId,
    setSessionId: setSessionId,
    health: function () { return request('GET', '/api/health', { session: false }); }
  };
})(typeof window !== 'undefined' ? window : this);
