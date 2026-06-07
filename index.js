/**
 * Process entry point — delegates immediately to the application core.
 * This file is intentionally minimal: it exists only to satisfy Node.js's
 * convention of a root-level index.js and Railway's start command (node index.js).
 * All business logic lives in src/app.js.
 */

'use strict';

const { startScheduledMode, runBot } = require('./src/app');

startScheduledMode();

// Export runBot for manual on-demand runs via:  npm run run:now
module.exports = { runBot };
