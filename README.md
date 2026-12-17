# AI Shorts Studio

Single-page mobile-first web & PWA studio that turns any phone video up to **1 hour (65 min max, 2.5 GB)** into **10 fully edited 9:16 Shorts** using Gemini AI and open-source FFmpeg—at ₹0 extra API cost.

## Features
- **Single-Page Workflow**: Upload phone video (`MP4`, `MOV`, `WEBM`) → Choose Shorts editing settings → Tap **Auto-Create 10 Edited Shorts**.
- **Async 1-Hour AI Analysis**: Splits long videos into overlapping 20-minute audio + keyframe segments so Gemini (`gemini-4-hydrogen`) selects 10 balanced, non-overlapping moments with hooks, descriptions, and timed captions without HTTP timeouts.
- **Full FFmpeg Auto-Editing**:
  - 9:16 Smart Crop (`Left / Center / Right`) or `Fit + Blur Background` (`720p` / `1080p`)
  - Animated burned-in `.ass` subtitles (`Viral Pop`, `Clean Dark Box`, `Violet Glow`, `Minimal`, or `Off`) with English + Gujarati (`Noto Sans Gujarati`) glyph support
  - Opening hook zoom, fade transitions, color polish, optional ambient music bed, and optional hook SFX
- **Phone Download & PWA**: Direct MP4 download, **Save to Phone** (`navigator.share` file support on mobile), **Download All (.zip)**, IndexedDB offline caching of finished Shorts, and Android/iOS PWA installability.

## Environment Variables
Set in `.env` or deployment Secrets:
- `GEMINI_API_KEY`: Required for server-side Gemini AI video analysis.
- `APP_URL`: Public URL of the deployed application.

## Scripts
- `npm run dev` — Starts Express + Vite middleware server on port `3000`.
- `npm run build` — Builds production client bundle into `dist/`.
- `npm run start` — Starts production Node server (`tsx server.ts` / `node server.ts`).
