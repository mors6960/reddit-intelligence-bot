/**
 * Scheduler — sets up the daily cron job that triggers the bot pipeline.
 * Run time is loaded from the Google Sheets Settings tab at startup (HH:MM format).
 * Cron expression is built dynamically from the configured time.
 * Timezone is set to America/New_York — Eastern Time for North Carolina.
 */

'use strict';

const cron   = require('node-cron');
const logger = require('../modules/logger/logger.service');
const { SCHEDULER_TIMEZONE, SCHEDULER_DEFAULT_RUN_TIME } = require('../config/constants');

/**
 * Converts a HH:MM time string to a node-cron expression.
 * Falls back to the default run time if the format is invalid.
 *
 * @param {string} timeStr - Time string in HH:MM format (e.g., '08:00', '14:30')
 * @returns {string} node-cron expression (e.g., '0 8 * * *')
 */
function timeToCron(timeStr) {
  const [hourStr, minuteStr] = (timeStr || SCHEDULER_DEFAULT_RUN_TIME).split(':');
  const hours   = parseInt(hourStr,         10);
  const minutes = parseInt(minuteStr || '0', 10);

  const isValid =
    !isNaN(hours) && !isNaN(minutes) &&
    hours >= 0 && hours <= 23 &&
    minutes >= 0 && minutes <= 59;

  if (!isValid) {
    logger.warn(
      `Invalid run_time "${timeStr}" in Settings tab — defaulting to ${SCHEDULER_DEFAULT_RUN_TIME} ET`,
      { module: 'scheduler' }
    );
    const [dh, dm] = SCHEDULER_DEFAULT_RUN_TIME.split(':');
    return `${parseInt(dm, 10)} ${parseInt(dh, 10)} * * *`;
  }

  return `${minutes} ${hours} * * *`;
}

/**
 * Starts the daily cron scheduler.
 * Fires once per day at the configured Eastern Time run time.
 * Any error thrown by runBot is caught and logged — the scheduler keeps running.
 *
 * @param {Function} runBot   - Main pipeline function to call on each daily trigger
 * @param {string}   runTime  - Configured run time in HH:MM format (from Google Sheets)
 * @returns {object} node-cron task — call task.stop() to halt the scheduler
 */
function startScheduler(runBot, runTime) {
  const cronExpr = timeToCron(runTime);

  logger.info(`Scheduler started — runs daily at ${runTime} ET (cron: "${cronExpr}")`, {
    module: 'scheduler', timezone: SCHEDULER_TIMEZONE,
  });

  const task = cron.schedule(cronExpr, async () => {
    logger.info('Cron triggered — starting bot pipeline', { module: 'scheduler' });
    try {
      await runBot();
    } catch (err) {
      logger.logError('scheduler', err, { action: 'cronTrigger' });
    }
  }, {
    timezone: SCHEDULER_TIMEZONE,
  });

  return task;
}

module.exports = { startScheduler, timeToCron };
