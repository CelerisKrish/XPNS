<div align="center">

<img src="website/frontend/public/icon-512.png" alt="XPNS logo" width="96" />

# XPNS

**Expense reimbursements for Celeris Venture Systems.**
Photograph a bill and XPNS reads it. The founder approves it, and XPNS fills in the company's reimbursement Excel form.

[Open XPNS](https://xpns-1hov.onrender.com) · [Get the Android app](https://xpns-1hov.onrender.com/download) · [Releases](https://github.com/CelerisKrish/XPNS/releases)

</div>

<p align="center">
  <img src="docs/screenshots/dashboard.jpg" alt="The XPNS dashboard: the month's claim, budget, totals by status and spending charts" width="860" />
</p>

## Contents

- [How it works](#how-it-works)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Hosting](#hosting)
- [Android app](#android-app)
- [Notifications](#notifications)
- [Backups and restore](#backups-and-restore)
- [Checks and accuracy tests](#checks-and-accuracy-tests)
- [Security](#security)
- [Further reading](#further-reading)

## How it works

```mermaid
flowchart LR
    A[Employee photographs<br/>or uploads a bill] --> B[XPNS reads it<br/>Gemini, or on-server OCR]
    B --> C[Employee checks the fields<br/>and sends it]
    C --> D{Founder}
    D -- Approves --> E[Bill goes into the<br/>company Excel form]
    D -- Sends back / rejects --> C
    E --> F[Founder marks it paid<br/>with date and UTR]
```

Each step reaches the right people straight away: a live refresh on every open screen, an entry in the bell, and a phone notification.

## Features

**For employees**
- **Add a bill in seconds.**
  - Accepts photos (JPG, PNG, WebP, iPhone HEIC), PDFs (digital or scanned), Word and Excel files, and forwarded emails (`.eml`).
  - Also handles "no bill" entries such as auto fares.
  - Several bills can be uploaded at once.
- **XPNS reads it for you.** It fills in the shop, date, invoice number, items, total, GSTIN, CGST/SGST/IGST and payment mode, then checks the reading:
  - the total is found and the date is valid;
  - items and charges add up;
  - the GSTIN check digit is right;
  - CGST equals SGST.

  You confirm every field before anything is sent.
- **Less typing.**
  - A bill dated inside one of your trips joins that trip.
  - A shop you used before gets your usual category, project and spelling of its name.
- **Your month at a glance.**
  - Budget use, totals by status, spending by day, and spending by category.
  - Click a category to see only its bills.
- **Downloads.**
  - The company Excel form, a PDF claim with each bill as proof, and a JSON file of every detail.
  - In the Android app, files are saved to `Downloads/XPNS` and open directly.

**For founders**
- **Approvals.**
  - Approve, send back with a note, reject, reopen, or mark as paid (with date and UTR).
  - Every bill keeps its full history.
- **Fake-bill and duplicate checks.**
  - The same file can never be claimed twice.
  - Similar bills are flagged: same shop, date and amount, or same GSTIN and invoice number.
  - Edited or AI-made images are given a risk score.
- **People.**
  - Create accounts (there is no sign-up), reset passwords, and set monthly budgets (₹4,000 for employees and ₹5,000 for founders by default).
  - Record cash advances.
- **Insights, GST reports and search** across everyone's bills.

**The Excel form**
- One workbook per employee per year, written into the company template.
- Rows are never added and formulas are never touched.
- Bills with the same date, category and shop share a row, for example "Lunch + Dinner (2 bills)".
- If a month still needs more than the form's 16 rows, XPNS warns and combines further. Totals never change.
- Foreign bills are converted at the ECB rate for the bill date, and the employee can correct it.

## Screenshots

| Pick a category | Notifications | Android app |
| :---: | :---: | :---: |
| <img src="docs/screenshots/category-filter.jpg" alt="Spending by day filtered to Hotel after picking it in By category" width="380" /> | <img src="docs/screenshots/notifications.jpg" alt="The bell listing Bill sent for approval and Bill paid" width="250" /> | <img src="docs/screenshots/android-notification.jpg" alt="A Bill approved notification on an Android phone" width="190" /> |
| Click a slice to see only those bills | The sender and the founders each get their own note | Alerts arrive even when XPNS is closed |

| Sign in | Download page |
| :---: | :---: |
| <img src="docs/screenshots/android-sign-in.jpg" alt="XPNS sign-in screen on Android" width="190" /> | <img src="docs/screenshots/android-download.jpg" alt="XPNS for Android download page" width="190" /> |

All screenshots use synthetic demo data.

## Architecture

```mermaid
flowchart TB
    subgraph Clients
        W[Website<br/>React 19 + Vite]
        P[Android app<br/>Capacitor 9]
    end
    subgraph Render["Render (Singapore)"]
        S[Node.js + Express 5<br/>API and the built website]
    end
    subgraph Atlas["MongoDB Atlas (Mumbai)"]
        DB[(Bills, people, history,<br/>bill files in GridFS)]
    end
    G[Gemini<br/>bill reading]
    F[Firebase Cloud Messaging<br/>phone alerts]
    GH[GitHub Actions<br/>nightly encrypted backup]

    W --> S
    P --> S
    S --> DB
    S --> G
    S --> F --> P
    GH --> DB
```

- **One server** serves the API and the built website. The Android app opens the same server, so a web change reaches the app without a new APK.
- **Reading a bill:**
  - A digital PDF, Word, Excel or email bill is read from its own text on the server, which is instant.
  - Photos and scanned PDFs go to Gemini first, which takes about 3 seconds.
  - Tesseract on the server takes over when Gemini is off, out of quota or unreachable.
- **Photos are stored at a readable size.** The short side is kept to 1600 px, so a 4 MB phone photo becomes about 250 KB. Checks that need the original photo run before it is resized.
- **One change pipeline.** Every bill change goes through `services/changes.js`, which refreshes the open screens, writes the notifications and sends the phone alerts. See [website/FEATURES.md](website/FEATURES.md).

## Repository layout

| Path | What it is |
| --- | --- |
| [`website/backend/`](website/backend) | Node.js, Express 5, the official MongoDB driver (bill files in GridFS), zod. Sign-in, privacy rules, workflow, bill reading, Excel/PDF/JSON exports, notifications. |
| [`website/frontend/`](website/frontend) | React 19 (JSX), Vite, React Router, Tailwind CSS 4, SWR. Employee and founder screens; also the Android download page (`public/download.html`). |
| [`app/`](app) | The Android app: a Capacitor shell around the website, with native camera, downloads and push notifications. See [app/README.md](app/README.md). |
| [`website/eval/`](website/eval) | Field-by-field accuracy tests for the bill readers on public datasets. |
| [`docs/`](docs) | Decisions agreed with the company, and the screenshots above. |
| [`render.yaml`](render.yaml) | Render deployment blueprint. |
| [`.github/workflows/backup.yml`](.github/workflows/backup.yml) | Nightly encrypted database backup. |

## Run it locally

Needs Node.js 22.13 or newer (24 recommended).

```bash
# Backend: http://localhost:4000
cd website/backend
npm install
cp .env.example .env          # then set JWT_SECRET
npm run dev

# Frontend, in a second terminal: http://localhost:5173 (/api is proxied to :4000)
cd website/frontend
npm install
npm run dev
```

- **Database:**
  - Leave `MONGODB_URI` empty and XPNS starts its own MongoDB. It is downloaded once (about 100 MB) and kept in `website/backend/data/mongo`.
  - Or point `MONGODB_URI` at any MongoDB.
- **Excel template:** put the company's reimbursement template at `website/backend/templates/reimbursement-template.xlsx`. It is not committed. The tests use a synthetic copy.
- **Test accounts:** `npm run seed:team` in `website/backend` adds demo founders and employees with known passwords. Those passwords are public, so the script refuses to run against any database that isn't on this machine.
- **First founder on a new install:** this command asks for the password without showing it.

  ```bash
  npm run create-admin -- --email founder@company.com --name "Founder Name"
  ```

## Configuration

Set these in `website/backend/.env` locally, or in the Render dashboard. Secrets are never committed.

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs sign-in sessions. Required. |
| `MONGODB_URI`, `MONGODB_DB` | The database. Empty `MONGODB_URI` starts a local MongoDB. |
| `COOKIE_SECURE`, `SESSION_HOURS` | `true` behind https; sessions last 12 hours by default. |
| `ALLOWED_EMAIL_DOMAINS` | Restricts which email domains can be given accounts. |
| `TEMPLATE_PATH` | The company Excel template. The hosted server also keeps a copy in the database. |
| `GEMINI_ENABLED`, `GEMINI_API_KEY` | The AI bill reader. Get a key at https://aistudio.google.com/apikey. |
| `GEMINI_MODEL` | Models to try, best first. When one is out of quota, the next one reads the bill. |
| `GEMINI_DAILY_LIMIT`, `GEMINI_THINKING` | Daily cap on AI readings; `low` thinking answers about 3× sooner. |
| `FIREBASE_SERVICE_ACCOUNT` / `_FILE` | Firebase key for Android notifications (JSON, or a path to it). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push for browsers. |
| `MAX_UPLOAD_MB`, `FX_API_URL` | Upload size limit; exchange-rate source. |

## Hosting

XPNS runs at **https://xpns-1hov.onrender.com**.
- **Server:** Render, Singapore, created from [`render.yaml`](render.yaml). It deploys automatically on every push to `main`.
- **Database:** MongoDB Atlas, Mumbai.

| What to know | Detail |
| --- | --- |
| Free plan sleep | Render pauses the server after 15 idle minutes; the next visit takes up to a minute. The Starter plan removes this. |
| Database size | Atlas M0 holds 512 MB. Photos are stored small, so this lasts years. |
| Secrets | `JWT_SECRET`, the Atlas address, the Gemini key and the Firebase key are set in the Render dashboard (Firebase as a Secret File). |

## Android app

**For users:** open https://xpns-1hov.onrender.com/download on the phone, or install the APK from the [latest release](https://github.com/CelerisKrish/XPNS/releases/latest).
- From 1.0.3 on, updates install straight over the app.
- Anyone on 1.0.2 or older uninstalls it once first. Their bills are kept on the server.

**For developers:** the app is a Capacitor shell, and [app/README.md](app/README.md) has the full guide. Release builds are signed with the Celeris release key:

```powershell
cd app
npm install
npx cap sync android
cd android
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
.\gradlew.bat assembleRelease      # signed when app/android/keystore.properties exists
```

- **Where the key lives:**
  - `app/android/keystore.properties` points at the key and holds its password. It is git-ignored, as are `*.jks` and `*.keystore`.
  - Keep the key backed up outside the repository. Without it, no update can be installed over the app.
- **For each release:**
  - raise `versionCode` and `versionName` in `app/android/app/build.gradle`;
  - attach the APK to a GitHub release;
  - update the version and link in `website/frontend/public/download.html`.

## Notifications

| Event | Who is told |
| --- | --- |
| Bill sent | Every founder: "New bill from …" with the shop, amount and bill checks. The sender: "Bill sent for approval". |
| Approved, sent back, rejected, reopened, paid | The bill's owner, with the founder's note where there is one. |

- **Where they appear:**
  - in the bell inside XPNS;
  - on Android phones through Firebase Cloud Messaging, even when the app is closed (tapping one opens the bill);
  - in desktop browsers through web push.
- **How the server sends to Firebase:** it signs its own Google token (`services/fcm.js`), so no Firebase SDK is needed on the server.

## Backups and restore

The free Atlas tier has no backups of its own. XPNS has two:

| Backup | When | Where | Kept |
| --- | --- | --- | --- |
| GitHub Actions ([`backup.yml`](.github/workflows/backup.yml)) | Nightly at 03:00 IST, or on demand from the Actions tab | Encrypted artifact (AES-256) | 90 days |
| Windows task on the office PC | Daily at 1 PM, when the PC is on | `Desktop\XPNS-app\backups` | Newest 30 |

- **Why the GitHub backup is encrypted:** it is encrypted before upload because anyone signed in to GitHub can download a public repository's artifacts.
- **Repository secrets it needs:** `ATLAS_URI` and `BACKUP_PASSPHRASE`. The founders keep the passphrase.
- **Tested:** a full restore was compared with live data and matched exactly, including every bill photo.

To restore, download a backup from the Actions tab, then:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in xpns-backup.tar.gz.enc -pass "file:/path/to/backup-passphrase.txt" | tar -xz
cd website/backend
node --env-file=.env src/cli/restore.js --from <the xpns-… folder> --db xpns_restored
```

- `restore.js` refuses to overwrite a database that already holds data unless `--replace` is given.
- To take a manual backup: `node --env-file=.env src/cli/backup.js --out <folder>`.

## Checks and accuracy tests

```bash
cd website/backend  && npm run lint && npm test     # 155 tests
cd website/frontend && npm run lint && npm test && npm run build
```

- **What the backend tests cover:** sign-in and privacy rules, the workflow, duplicates, Excel and PDF output, bill reading, notifications, phone alerts and the first-password rule.
- **The Excel template in tests:** they run against a synthetic copy of the form. If the real template is present, one more test fills it.

Accuracy of the bill readers, field by field, on public receipt and invoice datasets downloaded into `.eval-data/` (git-ignored, never used for training):

```bash
cd website
node eval/download.js 50 30                                  # SROIE + CORD v2 receipts
node eval/download-invoices.js                               # Invoice Extraction Benchmark v1
node eval/run.js local receipts                              # on-server reader
node --env-file=backend/.env eval/run.js gemini receipts 30  # AI reader (uses Gemini quota)
```

## Security

- **No sign-up.** A founder creates every account. A first password set by someone else must be changed before XPNS opens, and the server refuses every other request until it is.
- **Private by default.** Employees see only their own bills; founders see everyone's. Bill files are served only to their owner and the founders.
- **Tamper evidence.**
  - Every bill file has a SHA-256 fingerprint.
  - Downloads show the fingerprint and whether the stored file still matches it.
  - Signs of editing or AI generation are recorded when the bill is uploaded.
- **Secrets stay out of git.**
  - Not committed: `.env`, Firebase keys, `google-services.json`, the signing key, the Excel template, and local databases and storage.
  - Logs never contain bill contents or keys.

## Further reading

- [website/FEATURES.md](website/FEATURES.md): how features connect through the change pipeline, and who is told what.
- [docs/DECISIONS.md](docs/DECISIONS.md): the decisions agreed with Celeris before building.
- [app/README.md](app/README.md): the Android app in detail.

---

<sub>Built for Celeris Venture Systems by Krish Hingu.</sub>
