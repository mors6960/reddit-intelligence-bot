/**
 * Application core — pipeline orchestration and scheduler startup.
 *
 * The full daily pipeline:
 *   1. Initialize Google Sheets (create headers if tabs are new)
 *   2. Load settings from the Settings tab (subreddits, keywords, run time, etc.)
 *   3. Fetch keyword-matching posts from configured NC subreddits via Reddit OAuth2
 *   4. Deduplicate against post URLs already stored in the Results tab
 *   5. Process each new post through OpenAI (summary + content ideas + captions + poll)
 *   6. Batch-save all results to Google Sheets in a single API call
 *   7. Send a formatted HTML report to the configured recipient via Gmail API
 *
 * Manual trigger : npm run run:now  (calls runBot() directly)
 * Scheduled mode : npm start        (calls startScheduledMode() → cron → runBot())
 */

'use strict';

const sheetsService = require('./modules/sheets/sheets.service');
const redditService = require('./modules/reddit/reddit.service');
const openaiService = require('./modules/openai/openai.service');
const emailService  = require('./modules/email/email.service');
const logger        = require('./modules/logger/logger.service');
const { startScheduler } = require('./cron/scheduler');

// Wire the sheets service into the logger so it can write to the Logs tab.
// Must happen before any pipeline code runs so early errors are captured in Sheets.
logger.setSheetsService(sheetsService);

/**
 * Generates a unique run ID for log correlation across all pipeline steps.
 * Format: 'run-YYYY-MM-DD-HH-MM-SS'
 *
 * @returns {string} Unique run identifier derived from the current timestamp
 */
function generateRunId() {
  return `run-${new Date().toISOString().replace(/[:.]/g, '-').replace('T', '-').substring(0, 23)}`;
}

/**
 * Executes the full Reddit intelligence pipeline end-to-end.
 * Called once per day by the cron scheduler, or on-demand via `npm run run:now`.
 *
 * Error strategy:
 * - Settings / Sheets init failure: pipeline aborts, error is logged
 * - Reddit subreddit failure: that subreddit is skipped, others continue
 * - OpenAI post failure: that post is skipped, others continue
 * - Email send failure: logged, bot continues — email is non-critical
 *
 * @returns {Promise<void>}
 */
async function runBot() {
  const runId   = generateRunId();
  const runDate = new Date().toISOString();
  let newPosts  = [];
  let settings  = null;

  logger.logRunStart(runId);

  try {
    // Step 1: Initialize Google Sheets — writes headers to Results and Logs tabs if empty
    await sheetsService.initialize();

    // Step 2: Load settings from the Google Sheets Settings tab
    logger.info('Loading settings from Google Sheets', { module: 'runner', runId });
    settings = await sheetsService.getSettings();

    logger.info('Settings loaded', {
      module:       'runner',
      runId,
      subreddits:   settings.subreddits.map(s => `r/${s}`),
      keywordCount: settings.keywords.length,
      maxPosts:     settings.maxPostsPerRun,
      model:        settings.openaiModel,
    });

    // Step 3: Fetch posts from Reddit, filtered by keywords
    const rawPosts = await redditService.fetchPosts(
      settings.subreddits,
      settings.keywords,
      settings.maxPostsPerRun,
    );

    // Step 3a: No matching posts today — send empty report and exit
    if (rawPosts.length === 0) {
      logger.info('No matching posts found — sending empty report', { module: 'runner', runId });
      await emailService.sendEmptyReport(
        settings.recipientEmail, runDate, settings.subreddits, settings.keywords
      );
      logger.logRunEnd(runId, 'success', 0);
      return;
    }

    // Step 4: Remove posts that are already stored in the Results tab
    const existingUrls = await sheetsService.getExistingPostUrls();
    const freshPosts   = rawPosts.filter(post => !existingUrls.has(post.url));

    logger.info('Deduplication complete', {
      module:    'runner',
      runId,
      fetched:   rawPosts.length,
      fresh:     freshPosts.length,
      skipped:   rawPosts.length - freshPosts.length,
    });

    // Step 4a: All posts were already processed — send empty report and exit
    if (freshPosts.length === 0) {
      logger.info('All matched posts were duplicates — sending empty report', { module: 'runner', runId });
      await emailService.sendEmptyReport(
        settings.recipientEmail, runDate, settings.subreddits, settings.keywords
      );
      logger.logRunEnd(runId, 'success', 0);
      return;
    }

    // Step 5: Process each new post through the OpenAI pipeline
    const enrichedPosts = await openaiService.processPosts(freshPosts, settings.openaiModel);

    // Step 6: Shape results into the format expected by the Sheets Results tab
    newPosts = enrichedPosts.map(post => ({
      date:            runDate,
      subreddit:       post.subreddit,
      post_title:      post.title,
      post_url:        post.url,
      upvotes:         post.upvotes,
      comments:        post.comments,
      ai_summary:      post.summary        || '',
      content_ideas:   post.content_ideas  || '',
      captions:        post.captions       || '',
      poll_suggestion: post.poll_suggestion || '',
    }));

    // Step 7: Batch-save all results to Google Sheets in a single API call
    await sheetsService.batchAppendResults(newPosts);

    // Step 8: Send the formatted daily email report
    await emailService.sendDailyReport(enrichedPosts, settings.recipientEmail, runDate);

    logger.logRunEnd(runId, 'success', newPosts.length);

  } catch (err) {
    logger.logError('runner', err, { runId, action: 'runBot' });
    logger.logRunEnd(runId, 'failure', newPosts.length);

    // Write an explicit failure row to the Logs tab for dashboard visibility
    sheetsService.appendLog({
      timestamp: new Date().toISOString(),
      level:     'error',
      message:   `Pipeline failed: ${err.message}`,
      module:    'runner',
      error:     err.message,
    }).catch(() => {}); // Never allow this secondary log write to crash the process
  }
}

/**
 * Starts the bot in scheduled mode.
 * Reads the configured run_time from Google Sheets then starts the cron scheduler.
 * Fatal errors during startup exit the process immediately — Railway will auto-restart.
 *
 * @returns {Promise<void>}
 */
async function startScheduledMode() {
  logger.info('Reddit Intelligence Bot starting in scheduled mode', { module: 'runner' });

  try {
    // Step 1: Initialize Sheets and load settings to retrieve the configured run time
    await sheetsService.initialize();
    const settings = await sheetsService.getSettings();

    // Step 2: Start the cron scheduler — fires once per day at settings.runTime Eastern
    startScheduler(runBot, settings.runTime);

    logger.info(`Bot running — daily report scheduled at ${settings.runTime} ET`, {
      module:     'runner',
      subreddits: settings.subreddits.map(s => `r/${s}`),
    });

  } catch (err) {
    logger.logError('runner', err, { action: 'startScheduledMode' });
    process.exit(1); // Fatal — cannot run without valid Google Sheets settings
  }
}

module.exports = { runBot, startScheduledMode };
