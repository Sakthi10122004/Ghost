const Papa = require('papaparse');

/**
 * Serialises form submissions as CSV.
 * @param {string[]} fields - column headers
 * @param {Array<Record<string, unknown>>} data - one object per row, keyed by header
 * @returns {string}
 */
function submissionsToCsv(fields, data) {
  return Papa.unparse({ fields, data });
}

module.exports = { submissionsToCsv };
