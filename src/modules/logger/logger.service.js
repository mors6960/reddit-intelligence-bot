/**
 * Logger service — structured logging to console and Google Sheets.
 * Console output is JSON in production (for Railway log aggregation) and
 * human-readable in development.
 * Google Sheets logging is fire-and-forget — it never blocks the pipeline.
 * Secrets, tokens, and API keys are never logged.
 */

'use strict';

const config = require('../../config/settings');

/** @enum {string} Valid log level values. */
const LEVEL = { DEBUG: 'debug', INFO: 'info', WARN: 'warn', ERROR: 'error' };

/**
 * Reference to the sheets service — injected after initialization to break the
 * circular dependency (sheets.service also requires logger.service).
 * @type {object|null}
 */
let sheetsService = null;

/**
 * Injects the sheets service after both modules are initialized.
 * Must be called from src/app.js before the pipeline runs.
 *
 * @param {object} sheets - Initialized sheets service instance
 */
function setSheetsService(sheets) {
  sheetsService = sheets;
}

/**
 * Builds a structured log entry with timestamp and service context.
 *
 * @param {string} level   - Log level
 * @param {string} message - Human-readable message
 * @param {object} meta    - Additional context fields (module, runId, errorCode, etc.)
 * @returns {object} Structured log entry ready for output
 */
function buildEntry(level, message, meta = {}) {
  return {
    timestamp:   new Date().toISOString(),
    level,
    message,
    service:     'reddit-intelligence-bot',
    environment: config.nodeEnv,
    ...meta,
  };
}

/**
 * Writes a log entry to stdout or stderr.
 * Production: JSON output for Railway's structured log aggregation.
 * Development: human-readable single-line format for easy reading.
 *
 * @param {object} entry - Structured log entry from buildEntry()
 */
function writeToConsole(entry) {
  if (config.isProd) {
    const line = JSON.stringify(entry);
    entry.level === 'error' || entry.level === 'warn'
      ? console.error(line)
      : console.log(line);
    return;
  }

  const { timestamp, level, message, module: mod, ...rest } = entry;
  const time    = timestamp.replace('T', ' ').split('.')[0];
  const lvl     = level.toUpperCase().padEnd(5);
  const prefix  = `[${mod || 'app'}]`;
  const ignored = new Set(['service', 'environment', 'stack']);
  const extras  = Object.entries(rest)
    .filter(([k]) => !ignored.has(k))
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' ');

  console.log(`${time} ${lvl} ${prefix} ${message}${extras ? '  ' + extras : ''}`);
}

/**
 * Core log dispatcher.
 * Suppresses debug logs in production.
 * Forwards warn/error entries to the Sheets Logs tab asynchronously.
 *
 * @param {string} level   - Log level
 * @param {string} message - Log message
 * @param {object} meta    - Optional extra context
 */
function log(level, message, meta = {}) {
  if (config.isProd && level === LEVEL.DEBUG) return;

  const entry = buildEntry(level, message, meta);
  writeToConsole(entry);

  // Fire-and-forget to Sheets — warn/error only, never await
  if (sheetsService && (level === LEVEL.ERROR || level === LEVEL.WARN)) {
    sheetsService.appendLog({
      timestamp: entry.timestamp,
      level:     entry.level,
      message:   entry.message,
      module:    meta.module   || '',
      error:     meta.errorMessage || '',
    }).catch(() => {
      // Silently swallow — console is authoritative
    });
  }
}

/**
 * Logs the start of a pipeline run with a unique run ID for correlation.
 *
 * @param {string} runId - Unique identifier for this pipeline execution
 */
function logRunStart(runId) {
  log(LEVEL.INFO, 'Bot run started', { runId, module: 'runner' });
}

/**
 * Logs the completion of a pipeline run and writes a summary to the Sheets Logs tab.
 *
 * @param {string} runId      - Unique identifier for this pipeline execution
 * @param {string} status     - 'success' or 'failure'
 * @param {number} postsFound - Number of new posts processed in this run
 */
function logRunEnd(runId, status, postsFound) {
  log(LEVEL.INFO, 'Bot run completed', { runId, status, postsFound, module: 'runner' });

  // Always write run summary to Sheets Logs tab for dashboard visibility
  if (sheetsService) {
    sheetsService.appendLog({
      timestamp: new Date().toISOString(),
      level:     status === 'success' ? 'info' : 'error',
      message:   `Run ${status} — ${postsFound} posts processed`,
      module:    'runner',
      error:     '',
    }).catch(() => {});
  }
}

/**
 * Logs a structured error with module context. Strips stack traces in production.
 *
 * @param {string} module       - Module name where the error occurred
 * @param {Error}  err          - The error object
 * @param {object} [context={}] - Optional additional context fields
 */
function logError(module, err, context = {}) {
  log(LEVEL.ERROR, err.message, {
    module,
    errorMessage: err.message,
    errorCode:    err.code || err.status || err.statusCode || 'UNKNOWN',
    stack:        config.isDev ? err.stack : undefined,
    ...context,
  });
}

module.exports = {
  setSheetsService,
  debug:       (msg, meta) => log(LEVEL.DEBUG, msg, meta),
  info:        (msg, meta) => log(LEVEL.INFO,  msg, meta),
  warn:        (msg, meta) => log(LEVEL.WARN,  msg, meta),
  error:       (msg, meta) => log(LEVEL.ERROR, msg, meta),
  logRunStart,
  logRunEnd,
  logError,
};
