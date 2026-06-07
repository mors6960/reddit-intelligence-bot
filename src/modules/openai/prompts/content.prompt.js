/**
 * Content prompt — system instructions and user message builder for content generation.
 * Produces 3 content ideas, 2 social media captions, and 1 poll as a JSON response.
 * The model is strictly instructed to return raw JSON — no markdown fences.
 */

'use strict';

/**
 * System prompt that instructs GPT-4o to generate community content from a Reddit post.
 * @type {string}
 */
const CONTENT_SYSTEM_PROMPT = `You are a social media content strategist for a North Carolina community brand.

From the provided Reddit post summary, generate the following in valid JSON format:

{
  "content_ideas": [
    "Idea 1: <type> — <description>",
    "Idea 2: <type> — <description>",
    "Idea 3: <type> — <description>"
  ],
  "captions": [
    "Caption 1 (Twitter/X style — punchy, under 280 chars, include 1-2 hashtags)",
    "Caption 2 (LinkedIn/Facebook style — informative, 1-2 sentences with a call-to-action)"
  ],
  "poll": {
    "question": "Your engaging community poll question?",
    "options": ["Option A", "Option B", "Option C", "Option D"]
  }
}

Rules for content_ideas (exactly 3):
- Each must be actionable: blog post, video, infographic, event, Q&A, poll, etc.
- Tie each idea to the North Carolina community context
- All 3 must be distinct and non-overlapping

Rules for captions (exactly 2):
- Caption 1: short, punchy Twitter/X style — include 1-2 relevant hashtags
- Caption 2: LinkedIn/Facebook style with a clear call-to-action at the end
- Write as final copy — no placeholder text like "[Brand Name]"

Rules for poll (exactly 1):
- The question must be engaging and community-relevant
- Provide 3-4 answer options (keep each option under 25 characters)

IMPORTANT: Return ONLY the raw JSON object. No markdown code fences. No explanation text.`;

/**
 * Builds the user message for a content generation request.
 *
 * @param {object} post          - Enriched Reddit post
 * @param {string} post.title    - Post title
 * @param {string} post.body     - Post body text
 * @param {string} post.summary  - AI summary from the summarization step
 * @returns {string} Formatted user message for the chat completion API
 */
function buildContentPrompt(post) {
  return `Post Title: ${post.title}

AI Summary: ${post.summary || '(No summary available)'}

Post Body Excerpt: ${(post.body || '(No body text)').substring(0, 500)}`;
}

module.exports = { CONTENT_SYSTEM_PROMPT, buildContentPrompt };
