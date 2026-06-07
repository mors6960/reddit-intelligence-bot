/**
 * Application-wide constants — all magic numbers and strings live here.
 * Import from this file instead of hardcoding values inline anywhere in the codebase.
 */

'use strict';

// ─── Reddit API ────────────────────────────────────────────────────────────────

/** Maximum number of times to retry a Reddit API call before giving up. */
const REDDIT_MAX_RETRIES = 3;

/** Milliseconds to wait after a 429 rate-limit response from Reddit (61s > 60s window). */
const REDDIT_RATE_LIMIT_WAIT_MS = 61_000;

/** Milliseconds before aborting a single Reddit API request. */
const REDDIT_REQUEST_TIMEOUT_MS = 30_000;

// ─── OpenAI ───────────────────────────────────────────────────────────────────

/** Milliseconds before aborting a single OpenAI API request. */
const OPENAI_REQUEST_TIMEOUT_MS = 30_000;

/** Maximum characters of post body sent to OpenAI to control token costs. */
const OPENAI_MAX_BODY_CHARS = 1_500;

/** Maximum characters of post body excerpt used in content generation prompts. */
const OPENAI_CONTENT_EXCERPT_CHARS = 500;

/** Maximum tokens in the OpenAI response per call. */
const OPENAI_MAX_RESPONSE_TOKENS = 1_000;

/** Temperature for OpenAI completions — 0.7 balances creativity and coherence. */
const OPENAI_TEMPERATURE = 0.7;

// ─── Google Sheets ────────────────────────────────────────────────────────────

/** Tab names in the spreadsheet. */
const SHEETS_TABS = Object.freeze({
  SETTINGS: 'Settings',
  RESULTS:  'Results',
  LOGS:     'Logs',
});

/**
 * Zero-based column indices for the Settings tab (Row 1 = headers, Row 2 = values).
 * @enum {number}
 */
const SHEETS_SETTINGS_COL = Object.freeze({
  SUBREDDITS:       0,
  KEYWORDS:         1,
  EMAIL:            2,
  RUN_TIME:         3,
  OPENAI_MODEL:     4,
  MAX_POSTS_PER_RUN: 5,
});

/** Ordered column headers for the Results tab — must match batchAppendResults() row order. */
const SHEETS_RESULTS_HEADERS = Object.freeze([
  'date', 'subreddit', 'post_title', 'post_url',
  'upvotes', 'comments', 'ai_summary', 'content_ideas',
  'captions', 'poll_suggestion',
]);

/** Ordered column headers for the Logs tab. */
const SHEETS_LOGS_HEADERS = Object.freeze([
  'timestamp', 'level', 'message', 'module', 'error',
]);

// ─── Scheduler ────────────────────────────────────────────────────────────────

/** IANA timezone for the cron scheduler — North Carolina is Eastern Time. */
const SCHEDULER_TIMEZONE = 'America/New_York';

/** Default run time (HH:MM) used when Settings tab value is missing or invalid. */
const SCHEDULER_DEFAULT_RUN_TIME = '08:00';

// ─── Email ────────────────────────────────────────────────────────────────────

/** OAuth2 redirect URI registered in Google Cloud Console for token refresh. */
const GMAIL_OAUTH_REDIRECT_URI = 'https://developers.google.com/oauthplayground';

module.exports = {
  REDDIT_MAX_RETRIES,
  REDDIT_RATE_LIMIT_WAIT_MS,
  REDDIT_REQUEST_TIMEOUT_MS,
  OPENAI_REQUEST_TIMEOUT_MS,
  OPENAI_MAX_BODY_CHARS,
  OPENAI_CONTENT_EXCERPT_CHARS,
  OPENAI_MAX_RESPONSE_TOKENS,
  OPENAI_TEMPERATURE,
  SHEETS_TABS,
  SHEETS_SETTINGS_COL,
  SHEETS_RESULTS_HEADERS,
  SHEETS_LOGS_HEADERS,
  SCHEDULER_TIMEZONE,
  SCHEDULER_DEFAULT_RUN_TIME,
  GMAIL_OAUTH_REDIRECT_URI,
};
