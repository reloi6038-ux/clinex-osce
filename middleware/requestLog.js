'use strict';

const MAX_ENTRIES = 200;
const entries = [];

function shouldLog(url) {
  return url.startsWith('/api/') || url.startsWith('/admin');
}

function requestLog(req, res, next) {
  if (!shouldLog(req.originalUrl)) return next();

  const start = Date.now();
  res.on('finish', () => {
    entries.push({
      ts: Date.now(),
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start
    });
    if (entries.length > MAX_ENTRIES) entries.shift();
  });
  next();
}

function getRecent(limit = 50) {
  const slice = entries.slice(-Math.min(limit, MAX_ENTRIES));
  return slice.reverse();
}

module.exports = { requestLog, getRecent };
