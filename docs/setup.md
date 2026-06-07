# Credential Setup Guide

Complete step-by-step guide to obtain all credentials required to run the Reddit Intelligence Bot.

---

## 1. Reddit API Credentials

1. Go to [https://www.reddit.com/prefs/apps](https://www.reddit.com/prefs/apps)
2. Click **"Create another app"**
3. Fill in the form:
   - **Name:** `reddit-intelligence-bot` (or any name)
   - **Type:** Select **script**
   - **Redirect URI:** `http://localhost:8080`
4. Click **"Create app"**
5. Copy the values:
   - **Client ID** — shown under the app name (short string below "personal use script")
   - **Client Secret** — shown next to "secret"

Add to `.env`:
```
REDDIT_CLIENT_ID=your_client_id
REDDIT_CLIENT_SECRET=your_client_secret
REDDIT_USER_AGENT=reddit-intelligence-bot/1.0.0
```

---

## 2. OpenAI API Key

1. Go to [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Click **"Create new secret key"**
3. Give it a name and copy the key immediately (shown only once)

Add to `.env`:
```
OPENAI_API_KEY=sk-proj-...
```

---

## 3. Google Sheets — Service Account

### 3a. Create a Google Cloud Project

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com)
2. Click **"Select a project"** → **"New Project"**
3. Name it `reddit-intelligence-bot` → **"Create"**

### 3b. Enable Google Sheets API

1. In your project, go to **APIs & Services → Library**
2. Search for **"Google Sheets API"** → Click → **"Enable"**

### 3c. Create a Service Account

1. Go to **APIs & Services → Credentials**
2. Click **"Create Credentials" → "Service Account"**
3. Fill in name: `reddit-bot-sheets` → **"Create and Continue"** → **"Done"**
4. Click the service account you just created
5. Go to the **"Keys"** tab → **"Add Key" → "Create new key"**
6. Select **JSON** → **"Create"**
7. A JSON file downloads — open it and copy the entire contents

Add to `.env`:
```
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"..."}
GOOGLE_SHEETS_ID=your_spreadsheet_id
```

### 3d. Create the Google Sheets Spreadsheet

1. Go to [https://sheets.google.com](https://sheets.google.com) and create a new spreadsheet
2. Rename the first sheet tab to **Settings**
3. Add two more tabs: **Results** and **Logs**
4. Copy the spreadsheet ID from the URL:
   - URL format: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`
5. Share the spreadsheet with the service account email (found in the JSON file, `client_email` field) — give **Editor** access

### 3e. Fill in Settings Tab

In the **Settings** tab, Row 1 = headers, Row 2 = your values:

| Column | Header | Example |
|--------|--------|---------|
| A | subreddits | `raleigh,charlotte,triangle,NorthCarolina` |
| B | keywords | `local business,community,events,housing` |
| C | email | `yourname@gmail.com` |
| D | run_time | `08:00` |
| E | openai_model | `gpt-4o` |
| F | max_posts_per_run | `20` |

---

## 4. Gmail API — OAuth2 Credentials

### 4a. Enable Gmail API

1. In your Google Cloud project, go to **APIs & Services → Library**
2. Search for **"Gmail API"** → Click → **"Enable"**

### 4b. Create OAuth2 Credentials

1. Go to **APIs & Services → Credentials**
2. Click **"Create Credentials" → "OAuth client ID"**
3. If prompted, configure the OAuth consent screen first:
   - User Type: **External** → Fill in app name and your email → Save
4. Back to Create OAuth client ID:
   - Application type: **Web application**
   - Name: `reddit-bot-gmail`
   - Authorized redirect URIs: add `https://developers.google.com/oauthplayground`
5. Click **"Create"** → Copy **Client ID** and **Client Secret**

### 4c. Get Refresh Token via OAuth Playground

1. Go to [https://developers.google.com/oauthplayground](https://developers.google.com/oauthplayground)
2. Click the gear icon (top right) → Check **"Use your own OAuth credentials"**
3. Enter your **Client ID** and **Client Secret** → Close
4. In the left panel, find **Gmail API v1** → Select `https://mail.google.com/`
5. Click **"Authorize APIs"** → Sign in with your Gmail account → Allow
6. Click **"Exchange authorization code for tokens"**
7. Copy the **Refresh token**

Add to `.env`:
```
GMAIL_CLIENT_ID=your_client_id
GMAIL_CLIENT_SECRET=your_client_secret
GMAIL_REFRESH_TOKEN=your_refresh_token
GMAIL_FROM_EMAIL=yourname@gmail.com
```

---

## 5. Final .env File

```env
# Reddit
REDDIT_CLIENT_ID=
REDDIT_CLIENT_SECRET=
REDDIT_USER_AGENT=reddit-intelligence-bot/1.0.0

# OpenAI
OPENAI_API_KEY=

# Google Sheets
GOOGLE_SHEETS_ID=
GOOGLE_SERVICE_ACCOUNT_JSON=

# Gmail
GMAIL_CLIENT_ID=
GMAIL_CLIENT_SECRET=
GMAIL_REFRESH_TOKEN=
GMAIL_FROM_EMAIL=

# App
NODE_ENV=production
```

Once all values are filled, run `npm run run:now` to test a manual run.
