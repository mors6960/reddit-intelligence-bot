/**
 * Settings configuration module — environment validation and centralized app config.
 * Validates all required environment variables on startup using Joi.
 * Crashes the process immediately with a descriptive error if any required var is missing.
 * All modules import from this file — process.env is never accessed directly elsewhere.
 */

'use strict';

require('dotenv').config();
const Joi = require('joi');

/**
 * Joi validation schema for all required environment variables.
 * The process exits immediately on any violation — fail fast before touching external services.
 */
const ENV_SCHEMA = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'staging', 'production').default('development'),

  REDDIT_CLIENT_ID:     Joi.string().required(),
  REDDIT_CLIENT_SECRET: Joi.string().required(),
  REDDIT_USER_AGENT:    Joi.string().required(),

  OPENAI_API_KEY: Joi.string().required(),
  OPENAI_MODEL:   Joi.string().default('gpt-4o'),

  GOOGLE_SHEETS_ID:            Joi.string().required(),
  GOOGLE_SERVICE_ACCOUNT_JSON: Joi.string().required(),

  GMAIL_CLIENT_ID:     Joi.string().required(),
  GMAIL_CLIENT_SECRET: Joi.string().required(),
  GMAIL_REFRESH_TOKEN: Joi.string().required(),
  GMAIL_FROM_EMAIL:    Joi.string().email().required(),
}).unknown(true);

/**
 * Validates all environment variables against the schema.
 * Reports every violation at once (abortEarly: false) and exits with code 1 on failure.
 *
 * @returns {object} Validated and coerced environment values
 */
function validateEnv() {
  const { error, value } = ENV_SCHEMA.validate(process.env, { abortEarly: false });

  if (error) {
    const issues = error.details.map(d => `  - ${d.message}`).join('\n');
    console.error(`\n[FATAL] Environment validation failed:\n${issues}`);
    console.error('\nFix: copy .env.example → .env and fill in all required values.\n');
    process.exit(1);
  }

  return value;
}

const env = validateEnv();

/**
 * Parses the service account JSON string into an object.
 * Crashes immediately if the string is not valid JSON.
 *
 * @param {string} raw - Raw JSON string from GOOGLE_SERVICE_ACCOUNT_JSON env var
 * @returns {object} Parsed service account credentials
 */
function parseServiceAccountJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    console.error('\n[FATAL] GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    console.error('Paste the minified service account JSON as a single line in .env\n');
    process.exit(1);
  }
}

/**
 * Centralized application configuration.
 * Provides typed, named access to all env vars — never read process.env directly outside this file.
 */
const config = {
  nodeEnv: env.NODE_ENV,
  isDev:   env.NODE_ENV === 'development',
  isProd:  env.NODE_ENV === 'production',

  reddit: {
    clientId:     env.REDDIT_CLIENT_ID,
    clientSecret: env.REDDIT_CLIENT_SECRET,
    userAgent:    env.REDDIT_USER_AGENT,
  },

  openai: {
    apiKey: env.OPENAI_API_KEY,
    model:  env.OPENAI_MODEL,
  },

  sheets: {
    spreadsheetId:      env.GOOGLE_SHEETS_ID,
    serviceAccountJson: parseServiceAccountJson(env.GOOGLE_SERVICE_ACCOUNT_JSON),
  },

  gmail: {
    clientId:     env.GMAIL_CLIENT_ID,
    clientSecret: env.GMAIL_CLIENT_SECRET,
    refreshToken: env.GMAIL_REFRESH_TOKEN,
    fromEmail:    env.GMAIL_FROM_EMAIL,
  },
};

module.exports = config;
