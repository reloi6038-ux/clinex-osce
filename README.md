# ClinEx OSCE

**Practice. Perform. Perfect Your Clinical Skills.**

ClinEx OSCE is an open-source, AI-powered Objective Structured Clinical Examination (OSCE) practice platform for medical students, graduates, doctors, nurses, and allied health professionals.

> **No sign-up. No login. No registration. No payments.** Open the site and start practising.

## Features

- **22 medical specialties** — from General Medicine to Psychiatry, Paediatrics, Cardiology, and Nursing Clinical Skills.
- **AI-generated stations** — Google Gemini creates original scenarios, patient demographics, vital signs, checklists, and model answers.
- **Simulated patients** — interactive virtual patients that stay in character during history-taking.
- **AI assessment** — rubric-based marking with per-task scores, overall grade, strengths, missed points, and learning recommendations.
- **PDF certificates** — landscape A4 certificates with unique ID, QR verification code, golden seal, and authorised signature.
- **Offline-capable PWA** — installable progressive web app with a service worker caching the app shell.
- **Anonymous by design** — no accounts; a per-browser `sessionId` is used for persistence.
- **Admin dashboard** — protected `/admin` route with live DB status, collection counts, and request log.

## Tech Stack

- **Backend:** Node.js, Express.js, MongoDB Atlas, Mongoose
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (no frameworks)
- **AI:** Google Gemini API (server-side only)
- **PWA:** manifest, service worker, localStorage
- **Testing:** Jest + Supertest (53 tests)

## Quick Start

```powershell
git clone https://github.com/YOUR_USERNAME/clinex-osce.git
cd clinex-osce
npm install
Copy-Item .env.example .env
# Fill in MONGODB_URI, GEMINI_API_KEY, ADMIN_USERNAME, ADMIN_PASSWORD
npm run dev
```
