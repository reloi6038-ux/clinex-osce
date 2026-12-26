'use strict';

// Set NODE_ENV before any test imports config/index.js
process.env.NODE_ENV = 'test';

// Silence dotenv v17+ "◇ injected env" log line during tests
process.env.DOTENV_CONFIG_QUIET = 'true';
