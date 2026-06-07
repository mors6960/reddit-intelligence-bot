/**
 * Sheets service — Google Sheets read/write for the bot's control center and dashboard.
 * Authenticates using a service account (no user password required).
 * All result writes are batched into a single API call to stay under the
 * 100 requests/100 seconds Google Sheets quota.
 * Deduplication prevents the same post URL from being stored twice across runs.
 * Sheets log writes are always fire-and-forget and never throw to callers.
 */

'use strict';

const { google }  = require('googleapis');
const config      = require('../../config/settings');
const logger      = require('../logger/logger.service');
const {
  SHEETS_TABS,
  SHEETS_SETTINGS_COL,
  SHEETS_RESULTS_HEADERS,
  SHEETS_LOGS_HEADERS,
} = require('../../config/constants');

const { spreadsheetId, serviceAccountJson } = config.sheets;

/** Cached Sheets API client — initialized once, reused for the lifetime of the process. */
let sheetsClient = null;

/**
 * Returns an authenticated Google Sheets API client using the service account.
 * Lazily creates the client on first call and caches it.
 *
 * @returns {Promise<object>} Authenticated googleapis Sheets v4 client
 * @throws {Error} If the service account JSON is invalid or the Sheets API scope is denied
 */
async function getClient() {
  if (sheetsClient) return sheetsClient;

  // Step 1: Create GoogleAuth with the service account credentials and Sheets scope
  const auth = new google.auth.GoogleAuth({
    credentials: serviceAccountJson,
    scopes:      ['https://www.googleapis.com/auth/spreadsheets'],
  });

  // Step 2: Create and cache the Sheets client
  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

/**
 * Ensures a tab has correct headers in row 1.
 * Only writes headers if row 1 is completely empty — safe to call on every startup.
 *
 * @param {object}   client  - Authenticated Sheets v4 client
 * @param {string}   tabName - Tab name (e.g., 'Results', 'Logs')
 * @param {string[]} headers - Ordered column header strings
 * @returns {Promise<void>}
 */
async function ensureHeaders(client, tabName, headers) {
  try {
    // Step 1: Read row 1 to check if headers already exist
    const res  = await client.spreadsheets.values.get({
      spreadsheetId,
      range: `${tabName}!A1:Z1`,
    });
    const row1 = res.data.values ? res.data.values[0] : [];

    // Step 2: Write headers only on first-time setup
    if (!row1 || row1.length === 0) {
      await client.spreadsheets.values.update({
        spreadsheetId,
        range:            `${tabName}!A1`,
        valueInputOption: 'RAW',
        requestBody:      { values: [headers] },
      });
      logger.info(`Headers written to "${tabName}" tab`, { module: 'sheets' });
    }
  } catch (err) {
    logger.logError('sheets', err, { action: 'ensureHeaders', tabName });
  }
}

/**
 * Reads bot configuration from the Settings tab (row 2, columns A–F).
 * Parses comma-separated lists into arrays and validates required fields.
 *
 * @returns {Promise<object>} Validated settings object
 * @returns {string[]} returns.subreddits       - Subreddit names to monitor
 * @returns {string[]} returns.keywords          - Lowercase keywords to filter by
 * @returns {string}   returns.recipientEmail    - Daily report recipient email
 * @returns {string}   returns.runTime           - HH:MM run time (Eastern)
 * @returns {string}   returns.openaiModel       - OpenAI model name
 * @returns {number}   returns.maxPostsPerRun    - Post cap per run
 * @throws {Error} If the Settings tab is empty or required columns are missing
 */
async function getSettings() {
  const client = await getClient();

  // Step 1: Read the single data row from Settings tab
  const res = await client.spreadsheets.values.get({
    spreadsheetId,
    range: `${SHEETS_TABS.SETTINGS}!A2:F2`,
  });
  const row = res.data.values ? res.data.values[0] : [];

  if (!row || row.length === 0) {
    throw new Error(
      'Settings tab is empty. Add your configuration to row 2 (see docs/setup.md).'
    );
  }

  // Step 2: Parse comma-separated lists, lowercase keywords, strip whitespace
  const subreddits = (row[SHEETS_SETTINGS_COL.SUBREDDITS] || '')
    .split(',').map(s => s.trim()).filter(Boolean);

  const keywords = (row[SHEETS_SETTINGS_COL.KEYWORDS] || '')
    .split(',').map(k => k.trim().toLowerCase()).filter(Boolean);

  const recipientEmail = (row[SHEETS_SETTINGS_COL.EMAIL]          || '').trim();
  const runTime        = (row[SHEETS_SETTINGS_COL.RUN_TIME]        || '08:00').trim();
  const openaiModel    = (row[SHEETS_SETTINGS_COL.OPENAI_MODEL]    || config.openai.model).trim();
  const maxPostsPerRun = parseInt(row[SHEETS_SETTINGS_COL.MAX_POSTS_PER_RUN] || '20', 10);

  // Step 3: Validate required fields before returning
  if (subreddits.length === 0) {
    throw new Error('Settings tab column A (subreddits) is empty. Add at least one subreddit name.');
  }
  if (keywords.length === 0) {
    throw new Error('Settings tab column B (keywords) is empty. Add at least one keyword.');
  }
  if (!recipientEmail) {
    throw new Error('Settings tab column C (email) is empty. Add the recipient email address.');
  }

  return { subreddits, keywords, recipientEmail, runTime, openaiModel, maxPostsPerRun };
}

/**
 * Fetches all post URLs stored in the Results tab for deduplication.
 * Returns a Set for O(1) membership checks when filtering new posts.
 * Returns an empty Set on error — pipeline continues without dedup protection.
 *
 * @returns {Promise<Set<string>>} Set of all post URLs already stored
 */
async function getExistingPostUrls() {
  try {
    const client = await getClient();

    // Read only column D (post_url) — avoids fetching unnecessary data
    const res  = await client.spreadsheets.values.get({
      spreadsheetId,
      range: `${SHEETS_TABS.RESULTS}!D2:D`,
    });
    const rows = res.data.values || [];
    return new Set(rows.map(r => r[0]).filter(Boolean));
  } catch (err) {
    logger.logError('sheets', err, { action: 'getExistingPostUrls' });
    return new Set();
  }
}

/**
 * Appends multiple enriched post results to the Results tab in a single API call.
 * Batching is critical — one call per run instead of one call per post prevents
 * exhausting the Google Sheets 100 requests/100 seconds quota.
 *
 * @param {Array<object>} results - Array of enriched post objects to persist
 * @param {string} results[].date            - ISO date string
 * @param {string} results[].subreddit       - Subreddit name
 * @param {string} results[].post_title      - Post title
 * @param {string} results[].post_url        - Full Reddit post URL
 * @param {number} results[].upvotes         - Upvote count
 * @param {number} results[].comments        - Comment count
 * @param {string} results[].ai_summary      - AI summary (2-3 sentences)
 * @param {string} results[].content_ideas   - 3 content ideas (newline-separated)
 * @param {string} results[].captions        - 2 captions (double-newline-separated)
 * @param {string} results[].poll_suggestion - Poll question + options (newline-separated)
 * @returns {Promise<void>}
 */
async function batchAppendResults(results) {
  if (!results || results.length === 0) return;

  const client = await getClient();

  // Build a 2D array matching SHEETS_RESULTS_HEADERS column order
  const rows = results.map(r => [
    r.date,            // A
    r.subreddit,       // B
    r.post_title,      // C
    r.post_url,        // D
    r.upvotes,         // E
    r.comments,        // F
    r.ai_summary,      // G
    r.content_ideas,   // H
    r.captions,        // I
    r.poll_suggestion, // J
  ]);

  await client.spreadsheets.values.append({
    spreadsheetId,
    range:            `${SHEETS_TABS.RESULTS}!A:J`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody:      { values: rows },
  });

  logger.info(`Saved ${results.length} result(s) to Sheets`, { module: 'sheets' });
}

/**
 * Appends a single log entry to the Logs tab.
 * Silently swallows all errors — Sheets logging must never interrupt the pipeline.
 *
 * @param {object} entry           - Log data to write
 * @param {string} entry.timestamp - ISO timestamp
 * @param {string} entry.level     - Log level (info|warn|error)
 * @param {string} entry.message   - Log message
 * @param {string} entry.module    - Originating module name
 * @param {string} entry.error     - Error message if applicable, empty string otherwise
 * @returns {Promise<void>}
 */
async function appendLog(entry) {
  try {
    const client = await getClient();

    await client.spreadsheets.values.append({
      spreadsheetId,
      range:            `${SHEETS_TABS.LOGS}!A:E`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: [[
          entry.timestamp,
          entry.level,
          entry.message,
          entry.module || '',
          entry.error  || '',
        ]],
      },
    });
  } catch {
    // Intentionally swallowed — console is authoritative
  }
}

/**
 * Initializes all required tabs with correct headers.
 * Safe to call on every startup — only writes headers when a tab is empty.
 *
 * @returns {Promise<void>}
 */
async function initialize() {
  const client = await getClient();
  await ensureHeaders(client, SHEETS_TABS.RESULTS, [...SHEETS_RESULTS_HEADERS]);
  await ensureHeaders(client, SHEETS_TABS.LOGS,    [...SHEETS_LOGS_HEADERS]);
  logger.info('Sheets service initialized', { module: 'sheets' });
}

module.exports = {
  initialize,
  getSettings,
  getExistingPostUrls,
  batchAppendResults,
  appendLog,
};
