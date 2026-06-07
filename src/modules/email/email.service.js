/**
 * Email service — sends the daily Reddit intelligence report via Gmail API OAuth2.
 * Authentication uses a stored refresh token — no Gmail password is required or stored.
 * The email body is built by the template layer and passed here as a raw HTML string.
 * Send failures are caught and logged — the bot continues running regardless.
 */

'use strict';

const { google }  = require('googleapis');
const config      = require('../../config/settings');
const logger      = require('../logger/logger.service');
const { buildReportHtml }       = require('./templates/report.template');
const { buildEmptyReportHtml }  = require('./templates/empty-report.template');
const { GMAIL_OAUTH_REDIRECT_URI } = require('../../config/constants');

/** Cached Gmail API client — initialized once per process lifetime. */
let gmailClient = null;

/**
 * Returns an authenticated Gmail API client using the stored OAuth2 refresh token.
 * The Google Auth library automatically refreshes the access token when it expires.
 *
 * @returns {Promise<object>} Authenticated googleapis Gmail v1 client
 * @throws {Error} If the token refresh fails (invalid or revoked refresh token)
 */
async function getGmailClient() {
  if (gmailClient) return gmailClient;

  // Step 1: Initialize OAuth2 client with the app's Gmail credentials
  const oauth2 = new google.auth.OAuth2(
    config.gmail.clientId,
    config.gmail.clientSecret,
    GMAIL_OAUTH_REDIRECT_URI,
  );

  // Step 2: Set the stored refresh token — access tokens are obtained automatically
  oauth2.setCredentials({ refresh_token: config.gmail.refreshToken });

  // Step 3: Create and cache the Gmail API client
  gmailClient = google.gmail({ version: 'v1', auth: oauth2 });
  return gmailClient;
}

/**
 * Encodes a string to base64url format as required by the Gmail API's raw message field.
 * RFC 4648 base64url replaces '+' with '-' and '/' with '_' and removes padding.
 *
 * @param {string} str - Plain text or HTML string to encode
 * @returns {string} Base64url-encoded string
 */
function toBase64Url(str) {
  return Buffer.from(str)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Constructs an RFC 2822 MIME email message and encodes it for the Gmail API.
 *
 * @param {string} to      - Recipient email address
 * @param {string} from    - Sender email address (must match the Gmail OAuth2 account)
 * @param {string} subject - Email subject line
 * @param {string} html    - Full HTML body content
 * @returns {string} Base64url-encoded RFC 2822 message
 */
function buildRawMessage(to, from, subject, html) {
  const lines = [
    `To: ${to}`,
    `From: ${from}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/html; charset=utf-8`,
    ``,
    html,
  ];

  return toBase64Url(lines.join('\r\n'));
}

/**
 * Sends the formatted daily intelligence report email.
 * Returns false instead of throwing on failure so the pipeline can log and continue.
 *
 * @param {Array<object>} posts          - Enriched post objects to include in the report
 * @param {string}        recipientEmail - Email address to send the report to
 * @param {string}        runDate        - ISO date string for the report date
 * @returns {Promise<boolean>} True if the email was sent successfully, false if it failed
 */
async function sendDailyReport(posts, recipientEmail, runDate) {
  try {
    const gmail = await getGmailClient();

    const dateLabel = new Date(runDate).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
    const subject = `Reddit Intelligence Report — ${posts.length} post${posts.length !== 1 ? 's' : ''} — ${dateLabel}`;
    const html    = buildReportHtml(posts, runDate);
    const raw     = buildRawMessage(recipientEmail, config.gmail.fromEmail, subject, html);

    await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });

    logger.info(`Daily report sent to ${recipientEmail}`, {
      module: 'email', postsCount: posts.length,
    });
    return true;
  } catch (err) {
    logger.logError('email', err, { action: 'sendDailyReport', recipientEmail });
    return false;
  }
}

/**
 * Sends a "no results found" notification email.
 * Returns false instead of throwing on failure so the pipeline can log and continue.
 *
 * @param {string}   recipientEmail - Email address to notify
 * @param {string}   runDate        - ISO date string for the report date
 * @param {string[]} subreddits     - Subreddits that were monitored
 * @param {string[]} keywords       - Keywords that were searched
 * @returns {Promise<boolean>} True if sent successfully, false if it failed
 */
async function sendEmptyReport(recipientEmail, runDate, subreddits, keywords) {
  try {
    const gmail = await getGmailClient();

    const dateLabel = new Date(runDate).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
    const subject = `Reddit Intelligence Report — No Results — ${dateLabel}`;
    const html    = buildEmptyReportHtml(runDate, subreddits, keywords);
    const raw     = buildRawMessage(recipientEmail, config.gmail.fromEmail, subject, html);

    await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });

    logger.info(`Empty report sent to ${recipientEmail}`, { module: 'email' });
    return true;
  } catch (err) {
    logger.logError('email', err, { action: 'sendEmptyReport', recipientEmail });
    return false;
  }
}

module.exports = { sendDailyReport, sendEmptyReport };
