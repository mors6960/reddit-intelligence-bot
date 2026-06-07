/**
 * Summary prompt — system instructions and user message builder for post summarization.
 * Produces a 2-3 sentence plain-English summary targeted at an NC community audience.
 */

'use strict';

/**
 * System prompt that instructs GPT-4o to summarize a Reddit post.
 * @type {string}
 */
const SUMMARY_SYSTEM_PROMPT = `You are an expert content analyst for a North Carolina community intelligence system.

Your task: Read a Reddit post and write a clear, plain-English summary in 2-3 sentences.

Rules:
- Write for a general audience who has not seen the original post
- Focus on the key topic, concern, or discussion point
- Mention specific NC locations or community context if present
- Do not use Reddit-specific jargon (no "OP", "TIL", "AITA", etc.)
- Be factual, neutral, and objective in tone
- Maximum 75 words`;

/**
 * Builds the user message for a summarization request.
 *
 * @param {object} post        - Normalized Reddit post
 * @param {string} post.title  - Post title
 * @param {string} post.body   - Post body text (already truncated upstream)
 * @param {string} post.url    - Full Reddit URL
 * @returns {string} Formatted user message for the chat completion API
 */
function buildSummaryPrompt(post) {
  return `Post Title: ${post.title}

Post Body: ${post.body || '(No body text — this is a link post)'}

Reddit URL: ${post.url}`;
}

module.exports = { SUMMARY_SYSTEM_PROMPT, buildSummaryPrompt };
