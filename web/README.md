# XPNS web app

Next.js (App Router) front end. It talks only to its own origin; `/api/*` is forwarded to the XPNS API
(`XPNS_API_URL`, default `http://127.0.0.1:8000`) so the session cookie stays first-party and httpOnly.

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
npx tsc --noEmit
npm run build
```

Bills are read in the browser with Tesseract.js (`src/lib/ocr`). The rules in `checks.ts` decide whether the
local reading is trusted; if any check fails the API's cloud reader is tried (when it is switched on).
