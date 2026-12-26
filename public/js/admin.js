'use strict';

(function () {
  const $ = (sel) => document.querySelector(sel);

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function formatUptime(seconds) {
    if (!seconds && seconds !== 0) return '—';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const parts = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    return parts.length ? parts.join(' ') : '<1m';
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function formatDuration(ms) {
    if (ms == null) return '—';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
  }

  function statusClass(code) {
    if (code >= 500) return 'err';
    if (code >= 400) return 'warn';
    return 'ok';
  }

  /* ---------- Renderers ---------- */

  function renderStatus(stats) {
    const cards = document.querySelectorAll('.status-card');
    cards.forEach((card) => {
      const key = card.dataset.key;
      const valueEl = card.querySelector('.status-value');
      const detailEl = card.querySelector('.status-detail');
      card.classList.remove('is-ok', 'is-warn', 'is-error');

      if (key === 'database') {
        const db = stats.database;
        card.classList.add(db.connected ? 'is-ok' : 'is-error');
        valueEl.textContent = db.connected ? 'Connected' : 'Disconnected';
        detailEl.textContent = db.connected
          ? `${db.name} · ${db.collections.length} collection${db.collections.length === 1 ? '' : 's'}`
          : 'Set MONGODB_URI in .env';
      } else if (key === 'gemini') {
        const g = stats.services;
        card.classList.add(g.geminiConfigured ? 'is-ok' : 'is-warn');
        valueEl.textContent = g.geminiConfigured ? 'Configured' : 'Not configured';
        detailEl.textContent = g.geminiConfigured
          ? g.geminiModel
          : 'Set GEMINI_API_KEY in .env';
      } else if (key === 'uptime') {
        card.classList.add('is-ok');
        valueEl.textContent = formatUptime(stats.system.uptimeSeconds);
        detailEl.textContent = `${stats.system.env} · Node ${stats.system.nodeVersion}`;
      } else if (key === 'memory') {
        card.classList.add('is-ok');
        valueEl.textContent = `${stats.system.memoryMb} MB`;
        detailEl.textContent = stats.system.platform;
      }
    });
  }

  function renderCollections(stats) {
    const tbody = document.querySelector('#collectionsTable tbody');
    const meta = $('#dbMeta');
    const cols = stats.database.collections || [];

    if (meta) {
      meta.textContent = stats.database.connected
        ? `${stats.database.name} · ${cols.length} collection${cols.length === 1 ? '' : 's'}`
        : 'Not connected';
    }

    if (!cols.length) {
      tbody.innerHTML =
        '<tr><td colspan="2" class="admin-table-empty">' +
        (stats.database.connected
          ? 'No collections yet — nothing has been written to the database.'
          : 'Database not connected.') +
        '</td></tr>';
      return;
    }

    tbody.innerHTML = cols
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.name)}</td><td class="num">${Number(c.count).toLocaleString()}</td></tr>`
      )
      .join('');
  }

  function renderRequests(requests) {
    const tbody = document.querySelector('#requestsTable tbody');
    const countEl = $('#requestsCount');

    if (countEl) countEl.textContent = String(requests.length);

    if (!requests.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="admin-table-empty">No requests logged yet.</td></tr>';
      return;
    }

    tbody.innerHTML = requests
      .map((r) => {
        const cls = statusClass(r.status);
        return (
          '<tr>' +
          `<td>${formatTime(r.ts)}</td>` +
          `<td>${escapeHtml(r.method)}</td>` +
          `<td class="col-path" title="${escapeHtml(r.path)}">${escapeHtml(r.path)}</td>` +
          `<td class="num"><span class="status-code ${cls}">${r.status}</span></td>` +
          `<td class="num">${formatDuration(r.durationMs)}</td>` +
          '</tr>'
        );
      })
      .join('');
  }

  function renderConfig(config) {
    const dl = $('#configList');
    const rows = [
      ['App', `${config.app} v${config.version}`],
      ['Environment', config.env],
      ['Port', String(config.port)],
      ['App URL', config.appUrl],
      ['Body limit', config.bodyLimit],
      ['Rate limit', `${config.rateLimit.max} / ${Math.round(config.rateLimit.windowMs / 60000)}min`],
      ['Gemini model', config.gemini.model],
      ['Gemini timeout', `${config.gemini.timeoutMs} ms`],
      ['Gemini retries', String(config.gemini.maxRetries)],
      ['Certificate signatory', `${config.certificate.signatoryName} — ${config.certificate.signatoryTitle}`]
    ];

    dl.innerHTML = rows
      .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
      .join('');
  }

  /* ---------- Data fetching ---------- */

  async function fetchAll() {
    const [statsRes, requestsRes, configRes] = await Promise.all([
      fetch('/api/admin/stats', { headers: { Accept: 'application/json' } }),
      fetch('/api/admin/requests?limit=50', { headers: { Accept: 'application/json' } }),
      fetch('/api/admin/config', { headers: { Accept: 'application/json' } })
    ]);

    if (!statsRes.ok || !requestsRes.ok || !configRes.ok) {
      throw new Error(
        `HTTP error — stats:${statsRes.status} requests:${requestsRes.status} config:${configRes.status}`
      );
    }

    const [stats, requests, config] = await Promise.all([
      statsRes.json(),
      requestsRes.json(),
      configRes.json()
    ]);

    renderStatus(stats.data);
    renderCollections(stats.data);
    renderRequests(requests.data);
    renderConfig(config.data);
  }

  /* ---------- Refresh button ---------- */

  function bindRefresh() {
    const btn = $('#refreshBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const original = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Refreshing…';
      try {
        await fetchAll();
      } catch (err) {
        console.error('[Admin] Refresh failed:', err);
        alert('Refresh failed: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = original;
      }
    });
  }

  /* ---------- Init ---------- */

  async function init() {
    bindRefresh();
    try {
      await fetchAll();
    } catch (err) {
      console.error('[Admin] Initial load failed:', err);
      const tbody = document.querySelector('#requestsTable tbody');
      if (tbody) {
        tbody.innerHTML =
          '<tr><td colspan="5" class="admin-table-empty">Failed to load — check the server console.</td></tr>';
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
