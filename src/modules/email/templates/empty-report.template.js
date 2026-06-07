/**
 * Empty report template — generates the HTML body for the "no results" notification email.
 * Sent when no Reddit posts matching the configured keywords were found today.
 */

'use strict';

/**
 * Builds the HTML body for a no-results notification email.
 * Shows the user which subreddits and keywords were checked so they can adjust settings.
 *
 * @param {string}   runDate    - ISO date string for the report date
 * @param {string[]} subreddits - Subreddit names that were monitored
 * @param {string[]} keywords   - Keywords that were searched for
 * @returns {string} Complete HTML document string
 */
function buildEmptyReportHtml(runDate, subreddits, keywords) {
  const formattedDate = new Date(runDate).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Reddit Intelligence Report — No Results</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:700px;margin:0 auto;padding:20px;">

    <div style="background:#ff4500;border-radius:8px 8px 0 0;padding:24px 30px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:26px;font-weight:700;">Reddit Intelligence Report</h1>
      <p style="margin:8px 0 0;color:#ffddcc;font-size:14px;">North Carolina Subreddits &bull; ${formattedDate}</p>
    </div>

    <div style="background:#fff;border:1px solid #e0e0e0;border-top:none;border-radius:0 0 8px 8px;padding:40px 30px;text-align:center;">
      <div style="font-size:52px;margin-bottom:16px;">&#128269;</div>
      <h2 style="color:#333;margin:0 0 10px;font-size:20px;">No Relevant Posts Found Today</h2>
      <p style="color:#666;margin:0 0 24px;font-size:14px;line-height:1.6;">
        No posts from the monitored subreddits matched your configured keywords today.
      </p>

      <div style="background:#f8f9fa;border-radius:6px;padding:16px 20px;display:inline-block;text-align:left;max-width:420px;width:100%;box-sizing:border-box;">
        <p style="margin:0 0 8px;font-size:13px;color:#555;line-height:1.5;">
          <strong>Monitored:</strong> ${subreddits.map(s => `r/${s}`).join(', ')}
        </p>
        <p style="margin:0;font-size:13px;color:#555;line-height:1.5;">
          <strong>Keywords:</strong> ${keywords.join(', ')}
        </p>
      </div>

      <p style="color:#aaa;font-size:12px;margin:24px 0 0;">
        Update keywords and subreddits in your Google Sheets dashboard to broaden results.
      </p>
    </div>

  </div>
</body>
</html>`;
}

module.exports = { buildEmptyReportHtml };
