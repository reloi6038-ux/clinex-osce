'use strict';

/**
 * Score-to-classification mapping.
 * Thresholds are inclusive lower bounds:
 *   fail        < 40
 *   borderline  40 .. 49.99
 *   pass        50 .. 69.99
 *   merit       70 .. 84.99
 *   distinction >= 85
 */
const CLASSIFICATION_THRESHOLDS = [
  { min: 85, label: 'distinction' },
  { min: 70, label: 'merit' },
  { min: 50, label: 'pass' },
  { min: 40, label: 'borderline' },
  { min: 0, label: 'fail' },
];

function classifyPercentage(percentage) {
  const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
  for (const { min, label } of CLASSIFICATION_THRESHOLDS) {
    if (pct >= min) return label;
  }
  return 'fail';
}

module.exports = { classifyPercentage, CLASSIFICATION_THRESHOLDS };
