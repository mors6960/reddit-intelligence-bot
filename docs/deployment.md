# Deployment Guide — Railway.app

Step-by-step instructions to deploy the Reddit Intelligence Bot on Railway.

---

## Prerequisites

- All credentials set up (see `setup.md`)
- [Railway account](https://railway.app) created
- [Railway CLI](https://docs.railway.app/develop/cli) installed (optional)

---

## 1. Push Code to GitHub

1. Create a new GitHub repository (private recommended)
2. Push the project:

```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/yourusername/reddit-intelligence-bot.git
git push -u origin main
```

---

## 2. Create a New Railway Project

1. Go to [https://railway.app/dashboard](https://railway.app/dashboard)
2. Click **"New Project"**
3. Select **"Deploy from GitHub repo"**
4. Connect your GitHub account if not already connected
5. Select the `reddit-intelligence-bot` repository
6. Railway will auto-detect it as a Node.js project

---

## 3. Set Environment Variables

1. In your Railway project, click the service → **"Variables"** tab
2. Add all variables from your `.env` file one by one:

| Variable | Value |
|----------|-------|
| `REDDIT_CLIENT_ID` | Your Reddit client ID |
| `REDDIT_CLIENT_SECRET` | Your Reddit client secret |
| `REDDIT_USER_AGENT` | `reddit-intelligence-bot/1.0.0` |
| `OPENAI_API_KEY` | Your OpenAI API key |
| `GOOGLE_SHEETS_ID` | Your spreadsheet ID |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Full JSON string (paste entire contents) |
| `GMAIL_CLIENT_ID` | Your Gmail OAuth2 client ID |
| `GMAIL_CLIENT_SECRET` | Your Gmail OAuth2 client secret |
| `GMAIL_REFRESH_TOKEN` | Your Gmail refresh token |
| `GMAIL_FROM_EMAIL` | Your Gmail address |
| `NODE_ENV` | `production` |

> **Important:** For `GOOGLE_SERVICE_ACCOUNT_JSON`, paste the entire JSON as a single line string.

---

## 4. Configure Start Command

Railway will use the `start` script from `package.json` automatically:

```json
"start": "node index.js"
```

If it does not pick it up automatically:
1. Go to **Settings** tab of your service
2. Set **Start Command** to: `node index.js`

---

## 5. Deploy

1. Railway deploys automatically on every push to `main`
2. Click **"Deploy"** to trigger a manual deploy
3. Watch the **Logs** tab to confirm the bot starts successfully

You should see:
```
Reddit Intelligence Bot starting in scheduled mode
Bot running — daily report scheduled at 08:00 ET
```

---

## 6. Verify the Bot is Running

**Test a manual run without waiting for the cron:**

Using Railway CLI:
```bash
railway run node -e "require('./index').runBot().catch(console.error)"
```

Or add a one-time trigger via the Railway console by temporarily changing the start command to:
```
node -e "require('./index').runBot().catch(console.error)"
```
Then revert back to `node index.js`.

---

## 7. Monitor Logs

- **Railway Logs** — real-time console output from the bot
- **Google Sheets Logs tab** — persistent run history, errors, post counts

---

## Pricing

Railway's free tier (Hobby plan) provides $5 credit/month — sufficient for this bot which runs once daily and has minimal compute requirements.

Estimated usage: **$0–$2/month** on Railway.

---

## Rollback

To rollback to a previous deployment:
1. Go to your Railway service → **"Deployments"** tab
2. Find the previous successful deployment
3. Click **"Rollback"**
