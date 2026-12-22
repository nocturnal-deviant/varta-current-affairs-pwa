# Varta — Current Affairs Cross-Check PWA

Zero-ad, zero-tracking, mobile-first Progressive Web App tailored for a Pixel 7 screen (`412 × 915`) with Android installability (`manifest.json` + `sw.js`), dark-first editorial design, local bookmarks, and cross-source story verification.

## Features
- **Live RSS/Atom proxy (`/api/feeds`)**: Zero-dependency fetcher that normalizes, sanitizes, and caches all 9 feeds for 15 minutes with zero browser CORS errors.
- **Automatic & manual updates**: Fetches on load, auto-refreshes every 15 minutes in the background (with visibility catch-up), shows a **Last updated** timestamp + Feed Status sheet, and supports touch **pull-to-refresh** plus a manual refresh button.
- **Multi-source categories**:
  - **National (India)**: The Hindu (direct RSS), The Indian Express (direct RSS with Google News RSS fallback), PIB India (English Google News RSS with official `pib.gov.in` fallback).
  - **Rural & Grassroots (India)**: Down To Earth (official Atom feed with `/stories.rss` & Google News RSS fallbacks), PARI (direct RSS attempt with Google News RSS fallback since `/en/rss/` returns 404), Village Square (direct RSS).
  - **International**: BBC World (direct RSS), Reuters World (Google News RSS proxy since Reuters retired public RSS in 2020), Al Jazeera (direct RSS).
- **Cross-Check bottom sheet**: Computes IDF-weighted proper-entity & bigram matches strictly against **other loaded sources**, shows matched topic chips, and includes one-tap links to search the exact headline on **Google News** and **Reuters**.
- **Privacy & Offline**: Zero ads, zero analytics, zero pop-ups, default Dark Mode (with Light Mode toggle), instant keyword search, and `localStorage` **Bookmarks** stored privately on your device.

## One-Click Free HTTPS Deployment
- **Vercel**: [Deploy with Vercel](https://vercel.com/new/import?s=https://github.com/nocturnal-deviant/varta-current-affairs-pwa) (uses `vercel.json` + `api/feeds.js` + `public/`)
- **Netlify**: [Deploy to Netlify](https://app.netlify.com/start/deploy?repository=https://github.com/nocturnal-deviant/varta-current-affairs-pwa) (uses `netlify.toml` + `netlify/functions/feeds.mjs` + `public/`)
- **Google Cloud Run**: Ready via `Dockerfile` (listens on `0.0.0.0:8080` via `PORT`).

## Run Locally
```bash
npm start
# Serves on http://localhost:4173
```

## Install on Pixel 7 (Android)
1. Open the deployed `https://` URL in Chrome on Android.
2. Tap `⋮` → **Install app / Add to Home screen** (or open the **Updated …** feed status sheet and tap **Install Varta on Android**).
