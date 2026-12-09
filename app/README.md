# XPNS Mobile App

Mobile client (Android & iOS) for **XPNS** — expense reimbursements for Celeris Venture Systems.

## Overview

The mobile app connects to the existing Node.js backend (`website/backend/`) over REST using Bearer token authentication (`POST /api/auth/login`). Bill OCR and PDF parsing run on the server (`POST /api/receipts/:id/extract`), keeping the mobile app lightweight and responsive on all devices.

## Planned Architecture

- **Framework:** React Native (Expo) in plain JavaScript (`.js` / `.jsx`)
- **Authentication:** Bearer token returned by `POST /api/auth/login`
- **Bill Capture & Extraction Flow:**
  1. Capture a photo or pick an image/PDF on the device.
  2. Upload the file to `POST /api/receipts`.
  3. Trigger server-side extraction via `POST /api/receipts/:id/extract` (Digital PDF → Tesseract.js → Gemini LLM fallback).
  4. Review/confirm extracted fields and submit the expense via `POST /api/expenses`.
- **Core Screens:**
  - Sign In
  - My Expenses & Expense Detail
  - Add a Bill (Camera / Gallery / PDF / Manual "No bill")
  - Trips & Trip Detail
  - Account

## Local Development

1. Start the backend from `website/backend/`:
   ```bash
   npm run dev
   ```
2. Configure the app's API base URL (e.g., `http://<your-machine-lan-ip>:4000` when testing on a physical device).

*(Setup and run instructions will be expanded here once the project is scaffolded.)*
