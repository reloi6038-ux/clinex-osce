'use strict';

module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.js'],

  setupFiles: ['<rootDir>/jest.setup.js'],

  moduleNameMapper: {
    // pdfkit (and its ESM dep fontkit) can't be loaded by Jest's CJS runtime.
    // Route tests don't call generateCertificatePDF; the unit test only checks
    // the buffer shape, so a fake PDFDocument is sufficient.
    '^pdfkit$': '<rootDir>/tests/mocks/pdfkit.js'
  },

  clearMocks: true,
  restoreMocks: true,
  verbose: true,
  collectCoverageFrom: [
    'controllers/**/*.js',
    'services/**/*.js',
    'middleware/**/*.js',
    'models/**/*.js',
    'routes/**/*.js',
    'utils/**/*.js',
    '!**/node_modules/**'
  ]
};
