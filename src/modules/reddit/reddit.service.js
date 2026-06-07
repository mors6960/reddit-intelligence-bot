/**
 * Reddit service — authenticates with Reddit via OAuth2 application-only flow
 * and fetches posts from configured North Carolina subreddits.
 * No Reddit account password is required — uses Client ID + Client Secret only.
 * Rate limiting (60 req/min) is handled with manual retry and exponential backoff.
 * Posts are keyword-filtered in-process before returning.
 * Individual subreddit errors are logged and skipped — other subreddits continue.
 */

'use strict';

const Snoowrap   = require('snoowrap');
const config     = require('../../config/settings');
const logger     = require('../logger/logger.service');
const {
  REDDIT_MAX_RETRIES,
  REDDIT_RATE_LIMIT_WAIT_MS,
  REDDIT_REQUEST_TIMEOUT_MS,
} = require('../../config/constants');

/** Cached snoowrap instance — authenticated once per process lifetime. */
let redditClient = null;

/**
 * Returns an authenticated Reddit client using application-only OAuth2.
 * The "application-only" flow (client credentials grant) reads public subreddits
 * without requiring any Reddit account username or password.
 *
 * @returns {Promise<Snoowrap>} Authenticated and configured snoowrap client
 * @throws {Error} If the Reddit OAuth2 authentication handshake fails
 */
async function getClient() {
  if (redditClient) return redditClient;

  // Step 1: Authenticate with Reddit using client credentials only (no user password)
  redditClient = await Snoowrap.fromApplicationOnlyAuth({
    userAgent:    config.reddit.userAgent,
    clientId:     config.reddit.clientId,
    clientSecret: config.reddit.clientSecret,
    deviceId:     'DO_NOT_TRACK_THIS_DEVICE',
  });

  // Step 2: Configure timeouts — manual retry handles rate limits, not snoowrap internals
  redditClient.config({
    requestTimeout:              REDDIT_REQUEST_TIMEOUT_MS,
    continueAfterRatelimitError: false,
    maxRetryAttempts:            0,
    warnings:                    false,
  });

  logger.info('Reddit client authenticated (application-only OAuth2)', { module: 'reddit' });
  return redditClient;
}

/**
 * Waits for the specified number of milliseconds.
 *
 * @param {number} ms - Milliseconds to pause
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Wraps a Reddit API call with retry logic for rate limit and transient network errors.
 *
 * Retry strategy:
 * - 429 rate limit → wait 61 seconds (just over Reddit's 60s window), then retry
 * - Network errors (ECONNRESET, ETIMEDOUT, etc.) → exponential backoff (2s, 4s, 8s, max 30s)
 * - All other errors → thrown immediately, no retry
 *
 * @param {Function} fn      - Async function wrapping the Reddit API call to retry
 * @param {number}   attempt - Current attempt number (1-indexed)
 * @returns {Promise<any>} Result of the first successful API call
 * @throws {Error} If all retry attempts are exhausted or the error is non-retryable
 */
async function withRetry(fn, attempt = 1) {
  try {
    return await fn();
  } catch (err) {
    const isRateLimit    = err.statusCode === 429 || (err.message || '').includes('rate limit');
    const isNetworkError = ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNREFUSED'].includes(err.code);

    if (attempt >= REDDIT_MAX_RETRIES) throw err;

    if (isRateLimit) {
      logger.warn(`Reddit rate limit — waiting 61s (attempt ${attempt}/${REDDIT_MAX_RETRIES})`, {
        module: 'reddit',
      });
      await sleep(REDDIT_RATE_LIMIT_WAIT_MS);
    } else if (isNetworkError) {
      const backoffMs = Math.min(1_000 * Math.pow(2, attempt), 30_000);
      logger.warn(`Reddit network error — retrying in ${backoffMs}ms (attempt ${attempt}/${REDDIT_MAX_RETRIES})`, {
        module: 'reddit', errorCode: err.code,
      });
      await sleep(backoffMs);
    } else {
      throw err; // 403, 404, etc. — non-retryable
    }

    return withRetry(fn, attempt + 1);
  }
}

/**
 * Returns true if a post's title or body contains at least one of the given keywords.
 * Matching is case-insensitive and checks both title and selftext.
 *
 * @param {object}   post     - snoowrap Submission object
 * @param {string[]} keywords - Lowercase keyword strings to search for
 * @returns {boolean}
 */
function matchesKeywords(post, keywords) {
  const haystack = `${(post.title || '').toLowerCase()} ${(post.selftext || '').toLowerCase()}`;
  return keywords.some(kw => haystack.includes(kw));
}

/**
 * Fetches hot posts from a single subreddit and filters them by keywords.
 * Returns normalized post objects containing only the fields needed downstream.
 *
 * @param {Snoowrap} client            - Authenticated Reddit client
 * @param {string}   subreddit         - Subreddit name (without r/ prefix)
 * @param {string[]} keywords          - Lowercase keywords to filter by
 * @param {number}   limitPerSubreddit - Max posts to fetch before filtering
 * @returns {Promise<Array<object>>} Normalized keyword-matching posts from this subreddit
 */
async function fetchSubredditPosts(client, subreddit, keywords, limitPerSubreddit) {
  const listing = await withRetry(() =>
    client.getSubreddit(subreddit).getHot({ limit: limitPerSubreddit })
  );

  const posts = [];
  for (const post of listing) {
    if (!matchesKeywords(post, keywords)) continue;

    posts.push({
      subreddit,
      title:    post.title,
      url:      `https://www.reddit.com${post.permalink}`,
      upvotes:  post.score,
      comments: post.num_comments,
      // Truncate body to limit OpenAI token usage — full text is rarely needed
      body:     (post.selftext || '').substring(0, 2_000),
      created:  new Date(post.created_utc * 1_000).toISOString(),
    });
  }

  return posts;
}

/**
 * Fetches keyword-matching posts from all configured subreddits.
 * Subreddits are processed sequentially to stay within Reddit's 60 req/min rate limit.
 * Failed subreddits are logged and skipped — others continue normally.
 * Results are sorted by upvotes descending and capped at maxPostsPerRun.
 *
 * @param {string[]} subreddits     - Subreddit names to monitor
 * @param {string[]} keywords       - Lowercase keywords to filter posts by
 * @param {number}   maxPostsPerRun - Total post cap across all subreddits
 * @returns {Promise<Array<object>>} Sorted, capped array of matching posts
 */
async function fetchPosts(subreddits, keywords, maxPostsPerRun) {
  const client = await getClient();
  const allPosts = [];

  // Fetch more per subreddit than the cap so filtering doesn't hit the limit too early
  const limitPerSubreddit = Math.max(25, Math.ceil((maxPostsPerRun * 2) / subreddits.length));

  logger.info(`Fetching from ${subreddits.length} subreddit(s)`, {
    module:     'reddit',
    subreddits: subreddits.map(s => `r/${s}`),
  });

  for (const subreddit of subreddits) {
    try {
      const posts = await fetchSubredditPosts(client, subreddit, keywords, limitPerSubreddit);
      logger.info(`r/${subreddit}: ${posts.length} matching post(s) found`, {
        module: 'reddit', subreddit,
      });
      allPosts.push(...posts);
    } catch (err) {
      // Log and continue — one failing subreddit must not block others
      logger.logError('reddit', err, { subreddit, action: 'fetchSubredditPosts' });
    }
  }

  // Sort by upvotes descending and cap at the configured maximum
  const sorted = allPosts.sort((a, b) => b.upvotes - a.upvotes);
  const result = sorted.slice(0, maxPostsPerRun);

  logger.info(`Reddit fetch complete — ${result.length} post(s) collected`, {
    module: 'reddit', totalBeforeCap: allPosts.length,
  });

  return result;
}

module.exports = { fetchPosts };
