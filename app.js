'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const compression = require('compression');
const { rateLimit } = require('express-rate-limit');

const config = require('./config');
const apiRoutes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimiter');
const adminAuth = require('./middleware/adminAuth');
const { requestLog } = require('./middleware/requestLog');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

/* ------------------------------------------------------------------ */
/* Core middleware                                                     */
/* ------------------------------------------------------------------ */

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(compression());
app.use(express.json({ limit: config.bodyLimit }));
app.use(express.urlencoded({ extended: true, limit: config.bodyLimit }));
if (config.env !== 'test') {
  app.use(morgan(config.env === 'production' ? 'combined' : 'dev'));
}
app.use(requestLog);

/* ------------------------------------------------------------------ */
/* Rate limiters                                                       */
/* ------------------------------------------------------------------ */

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many admin requests. Please wait 15 minutes.',
  },
});

/* ------------------------------------------------------------------ */
/* Admin protection — Basic auth + stricter rate limit                 */
/* ------------------------------------------------------------------ */

// Must be registered BEFORE the static handler so /admin.html is protected.
app.use(['/admin', '/admin.html', '/api/admin'], adminLimiter, adminAuth);

/* ------------------------------------------------------------------ */
/* API routes                                                          */
/* ------------------------------------------------------------------ */

app.use('/api', apiLimiter);
app.use('/api', apiRoutes);
app.use('/api', notFound); // 404 JSON for unknown /api/* paths

/* ------------------------------------------------------------------ */
/* Static frontend                                                     */
/* ------------------------------------------------------------------ */

const publicDir = path.join(__dirname, 'public');
app.use(
  express.static(publicDir, {
    extensions: ['html'],
    maxAge: config.env === 'production' ? '1h' : 0,
  })
);

/* ------------------------------------------------------------------ */
/* Global error handler (must be last)                                 */
/* ------------------------------------------------------------------ */

app.use(errorHandler);

module.exports = app;


