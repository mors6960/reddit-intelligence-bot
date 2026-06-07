# Reddit Intelligence Bot

An automated bot that monitors selected North Carolina subreddits daily, tracks keywords, generates AI-powered summaries and content ideas using OpenAI, and delivers a daily email report. Everything is managed through Google Sheets — no code changes required for normal operations.

---

## How It Works

1. **Scheduled Trigger** — A cron job runs daily at a configured time (set in Google Sheets). The bot starts automatically without any manual action.
2. **Reddit Monitoring** — The bot connects to Reddit using OAuth2 (Client ID + Client Secret only — no password). It fetches posts from selected North Carolina subreddits and filters them by configured keywords.
3. **Data Storage** — All relevant posts (title, URL, upvotes, comments, date) are stored in the Google Sheets Results tab with a timestamp.
4. **OpenAI Processing** — Each post is sent to OpenAI API to generate a plain-English summary, 3 content ideas, 2 social media captions, and a poll suggestion.
5. **Daily Email Report** — A formatted daily email is sent via Gmail API (OAuth2 — no password) containing all findings and AI-generated content.
6. **Error Logging** — Any errors (API failures, rate limits, etc.) are logged in the Logs tab in Google Sheets with timestamp and error details.

---

## Flow Diagram

```mermaid
flowchart TD
    START([App Start]) --> ENV["Validate ENV vars\nJoi Schema"]

    ENV -->|Invalid / Missing| CRASH1[/"💀 process.exit(1) — missing credentials"/]
    ENV -->|Valid| SHEETS_INIT["Initialize Google Sheets\nCreate headers on Results + Logs tabs"]

    SHEETS_INIT -->|Failed| CRASH2[/"💀 process.exit(1) — cannot connect to Sheets"/]
    SHEETS_INIT -->|Success| LOAD_SETTINGS["Load Settings from Sheets\nSettings tab Row 2"]

    LOAD_SETTINGS -->|Failed| CRASH3[/"💀 process.exit(1) — no valid settings"/]
    LOAD_SETTINGS -->|Success| CRON["Start node-cron Scheduler\nAmerica/New_York timezone\nrun_time from Settings tab"]

    CRON --> WAIT(["⏳ Waiting for daily cron trigger..."])
    WAIT -->|"⏰ Fires at configured time"| GEN_RUN_ID

    GEN_RUN_ID["Generate runId\nrun-YYYY-MM-DD-HH-MM-SS"] --> LOG_START["Log run start\nconsole + Sheets Logs tab"]

    LOG_START --> P_INIT["Initialize Google Sheets"]
    P_INIT -->|Failed| P_ERR["Log error to console + Sheets Logs tab"]
    P_ERR --> FAIL_END(["Run End — FAILURE"])
    FAIL_END --> WAIT

    P_INIT -->|Success| P_SETTINGS["Load Settings from Sheets\nsubreddits, keywords, email,\nrunTime, model, maxPosts"]
    P_SETTINGS -->|Failed| P_ERR

    P_SETTINGS -->|Success| REDDIT_START["Begin Reddit fetch loop\nfor each subreddit in list"]

    REDDIT_START --> FETCH["Call snoowrap API\nfetch hot posts for subreddit"]

    FETCH -->|"429 Rate Limited"| WAIT_61["Wait 61 seconds"]
    WAIT_61 --> FETCH

    FETCH -->|"Network Error"| BACKOFF{"Retry attempt?"}
    BACKOFF -->|"attempt 1 → wait 2s\nattempt 2 → wait 4s\nattempt 3 → wait 8s"| FETCH
    BACKOFF -->|"attempt > 3 — max retries exceeded"| SKIP_SUB["Skip this subreddit\nLog warning, continue"]

    FETCH -->|Success| KEYWORD["Filter posts by keywords\ncase-insensitive match\ntitle + body"]
    KEYWORD --> NEXT_SUB{"More subreddits?"}
    SKIP_SUB --> NEXT_SUB

    NEXT_SUB -->|Yes| FETCH
    NEXT_SUB -->|No — all done| SORT["Merge all matched posts\nSort by upvotes DESC\nCap at max_posts_per_run"]

    SORT -->|"0 posts matched"| SEND_EMPTY_1["Send Empty Report Email\nshows monitored subreddits + keywords"]

    SEND_EMPTY_1 -->|"Email sent"| END_ZERO(["Run End — SUCCESS — 0 posts"])
    SEND_EMPTY_1 -->|"Email failed"| LOG_EMAIL_ERR_1["Log email error\nnon-fatal — continue"]
    LOG_EMAIL_ERR_1 --> END_ZERO
    END_ZERO --> WAIT

    SORT -->|"Posts found"| DEDUP["Fetch existing post URLs\nfrom Results tab\nload into Set"]
    DEDUP --> FILTER["Remove already-processed posts\nSet.has URL lookup"]

    FILTER -->|"All posts already in Sheets"| SEND_EMPTY_2["Send Empty Report Email\nall results were duplicates"]
    SEND_EMPTY_2 -->|"Email sent"| END_DUP(["Run End — SUCCESS — 0 new posts"])
    SEND_EMPTY_2 -->|"Email failed"| LOG_EMAIL_ERR_2["Log email error\nnon-fatal — continue"]
    LOG_EMAIL_ERR_2 --> END_DUP
    END_DUP --> WAIT

    FILTER -->|"Fresh posts remain"| OPENAI_START["Begin OpenAI processing\nSequential — not parallel\navoids rate limits"]

    OPENAI_START --> SUMMARY["Generate Summary\nGPT-4o — max 75 words\nNC community focus"]
    SUMMARY -->|"OpenAI Error"| SKIP_POST["Skip this post\nLog warning\ncontinue to next post"]

    SUMMARY -->|Success| CONTENT["Generate Content\nGPT-4o — returns raw JSON\n3 content ideas\n2 captions\n1 poll"]
    CONTENT -->|"OpenAI Error"| SKIP_POST

    CONTENT -->|Success| PARSE["Parse JSON response\nregex extract {…}\nfallback if markdown fences present"]
    PARSE --> NEXT_POST{"More posts?"}
    SKIP_POST --> NEXT_POST

    NEXT_POST -->|Yes| SUMMARY
    NEXT_POST -->|"No — all posts processed"| SHAPE["Shape results for Sheets\ndate, subreddit, title, url,\nupvotes, comments, summary,\ncontent_ideas, captions, poll"]

    SHAPE --> BATCH["Batch Append to Sheets\nSingle API call — Results tab\nall rows in one request"]

    BATCH -->|"Sheets write failed"| LOG_SHEETS_ERR["Log Sheets error\nnon-fatal — continue to email"]
    BATCH -->|Success| SEND_REPORT
    LOG_SHEETS_ERR --> SEND_REPORT

    SEND_REPORT["Send Daily Report Email\nFormatted HTML\nOne card per post\nsummary + ideas + captions + poll"]

    SEND_REPORT -->|"Email sent"| LOG_RUN_END["Log run end — SUCCESS\npost count + duration\nto console + Sheets Logs tab"]
    SEND_REPORT -->|"Email failed"| LOG_EMAIL_ERR_3["Log email error\nnon-fatal"]
    LOG_EMAIL_ERR_3 --> LOG_RUN_END

    LOG_RUN_END --> SUCCESS_END(["Run End — SUCCESS"])
    SUCCESS_END --> WAIT
```

---

## Technology Stack

| Component  | Technology               | Purpose                                   |
| ---------- | ------------------------ | ----------------------------------------- |
| Runtime    | Node.js                  | Main bot engine                           |
| Reddit API | Reddit OAuth2 (snoowrap) | Fetch subreddit posts and comments        |
| AI         | OpenAI API (GPT-4o)      | Summaries, content ideas, captions, polls |
| Storage    | Google Sheets API v4     | Control center + reporting dashboard      |
| Email      | Gmail API (OAuth2)       | Daily email report delivery               |
| Scheduler  | node-cron                | Daily automated execution                 |
| Hosting    | Railway.app              | Cloud deployment                          |
| Logging    | Custom logger + Sheets   | Error tracking and run history            |

---

## Project Structure

```
reddit-intelligence-bot/
├── index.js                          # Entry point
├── package.json
├── .env.example                      # Template for required environment variables
├── .gitignore
│
├── src/
│   ├── app.js                        # Pipeline orchestration + scheduler startup
│   │
│   ├── config/
│   │   ├── settings.js               # Env validation (Joi) + centralized config
│   │   └── constants.js              # All app constants (timeouts, column indices, etc.)
│   │
│   ├── modules/
│   │   ├── logger/
│   │   │   └── logger.service.js     # Structured logging → console + Sheets Logs tab
│   │   ├── sheets/
│   │   │   └── sheets.service.js     # Google Sheets read/write operations
│   │   ├── reddit/
│   │   │   └── reddit.service.js     # Reddit OAuth2 auth and post fetching
│   │   ├── openai/
│   │   │   ├── openai.service.js     # OpenAI API calls (summary + content generation)
│   │   │   └── prompts/
│   │   │       ├── summary.prompt.js # Prompt for post summarization
│   │   │       └── content.prompt.js # Prompt for content ideas, captions, polls
│   │   └── email/
│   │       ├── email.service.js      # Gmail API email delivery
│   │       └── templates/
│   │           ├── report.template.js        # Daily report HTML template
│   │           └── empty-report.template.js  # No results HTML template
│   │
│   └── cron/
│       └── scheduler.js              # Daily cron job (America/New_York timezone)
│
└── docs/
    ├── setup.md                      # Step-by-step credential setup guide
    └── deployment.md                 # Railway deployment instructions
```

---

## Google Sheets Structure

Google Sheets serves as both the control center (inputs) and reporting dashboard (outputs).

| Tab      | Purpose             | Contents                                                                                       |
| -------- | ------------------- | ---------------------------------------------------------------------------------------------- |
| Settings | Control Center      | Subreddit list, keyword list, email address, run time, OpenAI model, max posts                 |
| Results  | Reporting Dashboard | Date, subreddit, post title, URL, upvotes, comments, AI summary, content ideas, captions, poll |
| Logs     | Error Tracking      | Timestamp, run status, errors, API response codes                                              |

### Settings Tab (Row 1 = Headers, Row 2 = Your Values)

| Column | Header            | Example Value                              |
| ------ | ----------------- | ------------------------------------------ |
| A      | subreddits        | `raleigh,charlotte,triangle,NorthCarolina` |
| B      | keywords          | `local business,community,events,housing`  |
| C      | email             | `yourname@gmail.com`                       |
| D      | run_time          | `08:00`                                    |
| E      | openai_model      | `gpt-4o`                                   |
| F      | max_posts_per_run | `20`                                       |

---

## Credentials Required

| Service       | What is needed                         | How to get it                                 |
| ------------- | -------------------------------------- | --------------------------------------------- |
| Reddit API    | Client ID + Client Secret + User Agent | `reddit.com/prefs/apps` — Create Script app   |
| OpenAI API    | Project-specific API key               | `platform.openai.com` — API Keys section      |
| Google Sheets | Service account JSON file              | Google Cloud Console → Service Accounts       |
| Gmail         | OAuth2 refresh token                   | Google OAuth Playground (see `docs/setup.md`) |

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env
# Fill in all values in .env

# 3. Configure Google Sheets
# See docs/setup.md for complete instructions

# 4. Test a manual run
npm run run:now

# 5. Start the daily scheduler
npm start
```

See `docs/setup.md` for complete credential setup instructions.
See `docs/deployment.md` for Railway deployment instructions.

---

## Expected Monthly Running Costs

| Service             | Cost                                |
| ------------------- | ----------------------------------- |
| Railway hosting     | $0 – $5/month                       |
| OpenAI API          | $1 – $5/month (typical daily usage) |
| Reddit API          | Free                                |
| Gmail API           | Free                                |
| Google Sheets API   | Free                                |
| **Total estimated** | **$1 – $10/month**                  |

---

## Developer

<div align="center">

### Shubham Mor
#### MERN Stack & Web3 Developer | Full Stack Developer

[![Email](https://img.shields.io/badge/Email-mors6960%40gmail.com-D14836?style=for-the-badge&logo=gmail&logoColor=white)](mailto:mors6960@gmail.com)
[![Phone](https://img.shields.io/badge/Phone-%2B91%208221042787-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](tel:+918221042787)
[![GitHub](https://img.shields.io/badge/GitHub-mors6960-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/mors6960)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Shubham%20Mor-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/shubham-mor-41727a202/)
[![Location](https://img.shields.io/badge/Location-India-FF9933?style=for-the-badge&logo=googlemaps&logoColor=white)](https://www.google.com/maps/place/India)

</div>

---

Results-driven Full Stack Developer with **2+ years of experience** building scalable backend systems, real-time applications, and blockchain-based platforms. Currently working as **MERN Stack Developer at Antier Solutions** (July 2024 – Present).

**Languages & Frameworks**

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=flat-square&logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)

**Databases & Cloud**

![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?style=flat-square&logo=mysql&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-232F3E?style=flat-square&logo=amazonaws&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)

**Blockchain & Web3**

![Ethereum](https://img.shields.io/badge/Ethereum-3C3C3D?style=flat-square&logo=ethereum&logoColor=white)
![Solidity](https://img.shields.io/badge/Solidity-363636?style=flat-square&logo=solidity&logoColor=white)
![Web3](https://img.shields.io/badge/Web3.js-F16822?style=flat-square&logo=web3dotjs&logoColor=white)
