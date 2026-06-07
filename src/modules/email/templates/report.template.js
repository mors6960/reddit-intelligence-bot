/**
 * Report email template — generates the full HTML body for the daily intelligence report.
 * Includes a header, stats bar, individual post cards with AI content, and a footer.
 * Exported as pure functions so the email service stays focused on sending only.
 */

'use strict';

/**
 * Renders a single enriched Reddit post as an HTML card.
 *
 * @param {object} post               - Enriched post with AI-generated content
 * @param {string} post.subreddit     - Subreddit name
 * @param {string} post.title         - Post title
 * @param {string} post.url           - Full post URL
 * @param {number} post.upvotes       - Upvote count
 * @param {number} post.comments      - Comment count
 * @param {string} post.summary       - AI plain-English summary
 * @param {string} post.content_ideas - Newline-separated content ideas
 * @param {string} post.captions      - Double-newline-separated captions
 * @param {string} post.poll_suggestion - Poll question + options (newline-separated)
 * @returns {string} HTML string for the post card
 */
function renderPostCard(post) {
  const contentIdeasHtml = post.content_ideas
    ? `<div style="margin:12px 0;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.5px;">Content Ideas</p>
        <ul style="margin:0;padding-left:18px;color:#333;font-size:14px;line-height:1.7;">
          ${post.content_ideas.split('\n').filter(Boolean).map(idea => `<li>${idea}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const captionsHtml = post.captions
    ? `<div style="margin:12px 0;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.5px;">Social Captions</p>
        ${post.captions.split('\n\n').filter(Boolean).map(c =>
          `<div style="background:#fff8f0;border:1px solid #ffe0c0;border-radius:4px;padding:8px 12px;margin-top:6px;font-size:13px;color:#333;line-height:1.5;">${c}</div>`
        ).join('')}
      </div>`
    : '';

  const pollHtml = post.poll_suggestion
    ? `<div style="margin:12px 0;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.5px;">Poll Suggestion</p>
        <div style="background:#f0f8ff;border:1px solid #c0d8f0;border-radius:4px;padding:10px 14px;margin-top:0;font-size:13px;color:#333;line-height:1.7;">
          ${post.poll_suggestion.split('\n').map((line, i) =>
            i === 0 ? `<strong>${line}</strong>` : `<div>${line}</div>`
          ).join('')}
        </div>
      </div>`
    : '';

  return `
  <div style="background:#fff;border:1px solid #e0e0e0;border-radius:8px;padding:20px;margin-bottom:20px;">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
      <span style="background:#ff4500;color:#fff;padding:3px 10px;border-radius:4px;font-size:12px;font-weight:700;">
        r/${post.subreddit}
      </span>
      <span style="color:#888;font-size:12px;">
        ${(post.upvotes || 0).toLocaleString()} upvotes &bull; ${(post.comments || 0).toLocaleString()} comments
      </span>
    </div>

    <h3 style="margin:0 0 10px;font-size:16px;">
      <a href="${post.url}" style="color:#0066cc;text-decoration:none;">${post.title}</a>
    </h3>

    ${post.summary ? `
      <div style="background:#f8f9fa;border-left:4px solid #0066cc;padding:10px 14px;margin:12px 0;border-radius:0 4px 4px 0;">
        <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.5px;">AI Summary</p>
        <p style="margin:0;color:#333;font-size:14px;line-height:1.6;">${post.summary}</p>
      </div>
    ` : ''}

    ${contentIdeasHtml}
    ${captionsHtml}
    ${pollHtml}
  </div>`;
}

/**
 * Builds the complete HTML body for the daily intelligence report email.
 *
 * @param {Array<object>} posts   - Array of enriched post objects to include
 * @param {string}        runDate - ISO date string for the report date
 * @returns {string} Complete HTML document string
 */
function buildReportHtml(posts, runDate) {
  const formattedDate = new Date(runDate).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Reddit Intelligence Report — ${formattedDate}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:700px;margin:0 auto;padding:20px;">

    <div style="background:#ff4500;border-radius:8px 8px 0 0;padding:24px 30px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:26px;font-weight:700;">Reddit Intelligence Report</h1>
      <p style="margin:8px 0 0;color:#ffddcc;font-size:14px;">North Carolina Subreddits &bull; ${formattedDate}</p>
    </div>

    <div style="background:#fff;padding:14px 30px;border-left:1px solid #e0e0e0;border-right:1px solid #e0e0e0;">
      <p style="margin:0;color:#555;font-size:14px;">
        <strong>${posts.length} relevant post${posts.length !== 1 ? 's' : ''}</strong> found matching your keywords.
        Each post has been analyzed by AI and enriched with content ideas, captions, and a poll suggestion.
      </p>
    </div>

    <div style="padding:20px 0;">
      ${posts.map(renderPostCard).join('')}
    </div>

    <div style="text-align:center;padding:20px;color:#aaa;font-size:12px;border-top:1px solid #e0e0e0;">
      <p style="margin:0;">Generated by Reddit Intelligence Bot &bull; North Carolina</p>
      <p style="margin:6px 0 0;">Update subreddits &amp; keywords in your Google Sheets dashboard</p>
    </div>

  </div>
</body>
</html>`;
}

module.exports = { buildReportHtml };
