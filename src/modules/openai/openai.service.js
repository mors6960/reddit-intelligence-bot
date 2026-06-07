/**
 * OpenAI service — generates AI-powered content from Reddit posts.
 * Produces summaries, 3 content ideas, 2 social media captions, and a community poll.
 * Post bodies are truncated before sending to manage token costs.
 * The OpenAI SDK handles rate limit retries automatically (maxRetries: 3 on client).
 * Individual post failures are caught and skipped — other posts continue processing.
 * Posts are processed sequentially to avoid concurrent request rate limit errors.
 */

'use strict';

const { OpenAI } = require('openai');
const config     = require('../../config/settings');
const logger     = require('../logger/logger.service');
const { SUMMARY_SYSTEM_PROMPT, buildSummaryPrompt } = require('./prompts/summary.prompt');
const { CONTENT_SYSTEM_PROMPT, buildContentPrompt } = require('./prompts/content.prompt');
const {
  OPENAI_REQUEST_TIMEOUT_MS,
  OPENAI_MAX_BODY_CHARS,
  OPENAI_MAX_RESPONSE_TOKENS,
  OPENAI_TEMPERATURE,
} = require('../../config/constants');

/** Cached OpenAI client — created once per process lifetime. */
let openaiClient = null;

/**
 * Returns the OpenAI client, creating it on first call.
 * The SDK's built-in retry (maxRetries: 3) handles 429 and 5xx responses automatically.
 *
 * @returns {OpenAI} Initialized OpenAI client instance
 */
function getClient() {
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey:     config.openai.apiKey,
      timeout:    OPENAI_REQUEST_TIMEOUT_MS,
      maxRetries: 3,
    });
  }
  return openaiClient;
}

/**
 * Calls the OpenAI Chat Completions API with a system + user message pair.
 *
 * @param {string} systemPrompt - Instructions defining the model's role and output format
 * @param {string} userMessage  - The post content to analyze
 * @param {string} model        - OpenAI model name (e.g., 'gpt-4o')
 * @returns {Promise<string>} The model's response content, trimmed
 * @throws {Error} If the API call fails after all SDK-level retries
 */
async function callOpenAI(systemPrompt, userMessage, model) {
  const client = getClient();

  const response = await client.chat.completions.create({
    model,
    messages:    [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userMessage  },
    ],
    temperature: OPENAI_TEMPERATURE,
    max_tokens:  OPENAI_MAX_RESPONSE_TOKENS,
  });

  return response.choices[0]?.message?.content?.trim() || '';
}

/**
 * Generates a 2-3 sentence plain-English summary for a Reddit post.
 *
 * @param {object} post       - Reddit post object
 * @param {string} post.title - Post title
 * @param {string} post.body  - Post body text (truncated to OPENAI_MAX_BODY_CHARS)
 * @param {string} post.url   - Full post URL
 * @param {string} model      - OpenAI model name
 * @returns {Promise<string>} Plain-English summary (max 75 words)
 * @throws {Error} If the OpenAI API call fails
 */
async function generateSummary(post, model) {
  const userMessage = buildSummaryPrompt({
    title: post.title,
    body:  (post.body || '').substring(0, OPENAI_MAX_BODY_CHARS),
    url:   post.url,
  });

  return callOpenAI(SUMMARY_SYSTEM_PROMPT, userMessage, model);
}

/**
 * Generates content ideas, social media captions, and a community poll.
 * Parses the model's JSON response into a typed object.
 * Falls back gracefully if the model returns malformed JSON.
 *
 * @param {object} post          - Reddit post enriched with AI summary
 * @param {string} post.title    - Post title
 * @param {string} post.body     - Post body text
 * @param {string} post.summary  - AI summary from generateSummary()
 * @param {string} model         - OpenAI model name
 * @returns {Promise<object>} Parsed content object { content_ideas, captions, poll }
 */
async function generateContent(post, model) {
  const userMessage = buildContentPrompt({
    title:   post.title,
    body:    post.body,
    summary: post.summary,
  });

  const raw = await callOpenAI(CONTENT_SYSTEM_PROMPT, userMessage, model);

  // Step 1: Extract JSON — model sometimes wraps in markdown code fences despite instructions
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    logger.warn('OpenAI content response contained no JSON — using raw text fallback', {
      module: 'openai', postTitle: post.title.substring(0, 60),
    });
    return { content_ideas: [raw], captions: [], poll: { question: '', options: [] } };
  }

  // Step 2: Parse the extracted JSON
  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    logger.warn('OpenAI content JSON parse failed — using raw text fallback', {
      module: 'openai', postTitle: post.title.substring(0, 60),
    });
    return { content_ideas: [raw], captions: [], poll: { question: '', options: [] } };
  }
}

/**
 * Converts the structured content object into flat strings for Google Sheets storage.
 *
 * @param {object}   content                - Parsed content from generateContent()
 * @param {string[]} content.content_ideas   - Array of 3 content idea strings
 * @param {string[]} content.captions        - Array of 2 caption strings
 * @param {object}   content.poll            - Poll object
 * @param {string}   content.poll.question   - Poll question text
 * @param {string[]} content.poll.options    - Array of 3-4 answer options
 * @returns {{ content_ideas: string, captions: string, poll_suggestion: string }}
 */
function formatForSheets(content) {
  const ideasStr    = (content.content_ideas || []).join('\n');
  const captionsStr = (content.captions || []).join('\n\n');

  let pollStr = '';
  if (content.poll?.question) {
    const options = (content.poll.options || [])
      .map((opt, i) => `${i + 1}. ${opt}`)
      .join('\n');
    pollStr = `${content.poll.question}\n${options}`;
  }

  return { content_ideas: ideasStr, captions: captionsStr, poll_suggestion: pollStr };
}

/**
 * Runs a single post through the full AI pipeline: summary → content ideas + captions + poll.
 * Partial failures are handled gracefully — the post is returned with whatever was generated.
 *
 * @param {object} post  - Reddit post object (title, body, url, subreddit, upvotes, comments)
 * @param {string} model - OpenAI model name from settings
 * @returns {Promise<object>} Post enriched with: summary, content_ideas, captions, poll_suggestion
 */
async function processPost(post, model) {
  const enriched = { ...post };

  // Step 1: Generate plain-English summary
  try {
    logger.debug(`Summarizing: ${post.title.substring(0, 60)}`, { module: 'openai' });
    enriched.summary = await generateSummary(post, model);
  } catch (err) {
    logger.logError('openai', err, { action: 'generateSummary', postTitle: post.title.substring(0, 60) });
    enriched.summary = '(Summary generation failed)';
  }

  // Step 2: Generate content ideas, captions, and poll using the summary
  try {
    logger.debug(`Generating content for: ${post.title.substring(0, 60)}`, { module: 'openai' });
    const content   = await generateContent({ ...post, summary: enriched.summary }, model);
    const formatted = formatForSheets(content);

    enriched.content_ideas   = formatted.content_ideas;
    enriched.captions        = formatted.captions;
    enriched.poll_suggestion = formatted.poll_suggestion;
  } catch (err) {
    logger.logError('openai', err, { action: 'generateContent', postTitle: post.title.substring(0, 60) });
    enriched.content_ideas   = '(Content generation failed)';
    enriched.captions        = '';
    enriched.poll_suggestion = '';
  }

  return enriched;
}

/**
 * Processes all Reddit posts through the full AI pipeline sequentially.
 * Sequential processing prevents concurrent OpenAI requests from hitting rate limits.
 * Individual post failures are caught and skipped — other posts are not affected.
 *
 * @param {Array<object>} posts - Array of Reddit post objects to process
 * @param {string}        model - OpenAI model name from settings
 * @returns {Promise<Array<object>>} Posts enriched with AI-generated content
 */
async function processPosts(posts, model) {
  const enriched = [];

  logger.info(`Starting AI processing of ${posts.length} post(s)`, { module: 'openai', model });

  for (const post of posts) {
    try {
      const result = await processPost(post, model);
      enriched.push(result);
      logger.info(`Processed: ${post.title.substring(0, 60)}`, { module: 'openai' });
    } catch (err) {
      logger.logError('openai', err, { action: 'processPost', postTitle: post.title.substring(0, 60) });
    }
  }

  logger.info(`AI processing complete — ${enriched.length}/${posts.length} post(s) enriched`, {
    module: 'openai',
  });

  return enriched;
}

module.exports = { processPosts };
