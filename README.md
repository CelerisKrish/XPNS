# XPNS

Expense reimbursements for Celeris Venture Systems. Employees photograph or upload a bill, XPNS reads it,
they confirm the details, and the founder approves. XPNS then fills the company's reimbursement Excel
automatically and keeps every bill, with all its details, in a downloadable JSON file.

## What it does

- **Sign in only.** No sign-up: the founder creates each person's account with their company email and their own password.
- **Private by default.** Employees see only their own bills. The founder sees everyone's. Bill images are served only to their owner and the founder.
- **Read the bill.** Photos (JPG, PNG, WebP, iPhone HEIC), PDFs (digital or scanned), Word and Excel files, forwarded emails (.eml, the attached bill is used), or "no bill" (auto fares). Several files at once, checked one by one. Printed, kaccha and UPI screenshots.
- **Reading the bill.** A digital PDF is read from its own text layer and stays on the server when every check passes.
  Photos and scans go to the AI reader (Gemini) when it is switched on; when it is off or out of quota, the bill is read on
  the device (Tesseract.js). Every reading is checked: total found, valid date, items + charges add up, GSTIN check
  digit, CGST = SGST. The employee always confirms the fields before submitting.
- **Less typing.** A bill dated inside one of the employee's trips goes on that trip, and a repeat vendor gets the
  employee's own last category, project and spelling of the name.
- **Trips.** Group site-visit bills under a trip; the trip's project/client fills the form's column.
- **Workflow.** Draft → Submitted → Approved / Rejected / Sent back → Paid (date and UTR), with a full history.
- **Duplicates.** The same file can't be claimed twice; similar bills (same vendor, date and amount, or same GSTIN + invoice) are flagged to the founder.
- **GST and currencies.** GSTIN, CGST, SGST, IGST captured. Foreign bills are converted at the bill-date ECB rate, which the employee can correct.
- **Excel.** One workbook per employee per year, written into the company template without adding rows or touching formulas.
  Bills with the same date, category and vendor share a row ("Lunch + Dinner (2 bills)"). If a month still needs more than the
  form's 16 rows, XPNS warns and combines further; totals never change.
- **JSON.** Every individual bill with every detail, downloadable by the employee (their own) and the founder (anyone, filtered).

## Layout

| Folder | What |
| --- | --- |
| `website/backend/` | Node.js 24, Express 5 (JavaScript), MongoDB (official `mongodb` driver; bill files in GridFS), zod. Auth, privacy rules, workflow, Excel and JSON exports, bill reading (Tesseract.js first, then Gemini). |
| `website/frontend/` | React 19 (JSX), Vite, React Router, Tailwind CSS 4, SWR. Employee and founder screens. |
| `docs/` | Decisions and open questions. |

The mobile app (Android + iOS) comes next; it will use the same API with a Bearer token (`POST /api/auth/login` returns one).

## Run it locally

Needs Node.js 24 or newer.

**Database.** XPNS stores everything in MongoDB: people, bills, history, notifications, and the bill files themselves (GridFS).
Set `MONGODB_URI` in `website/backend/.env` to the company's MongoDB. Leave it empty on a laptop and XPNS starts a MongoDB of its own
(downloaded once, about 100 MB) and keeps it in `website/backend/data/mongo`. Moving older SQLite data across: stop the backend, run
`npm run copy:sqlite` in `website/backend` once, start it again. The SQLite file is only read and stays as a backup.

```bash
# Backend
cd website/backend
npm install
cp .env.example .env                                  # then set JWT_SECRET
# Put the company's reimbursement template at website/backend/templates/reimbursement-template.xlsx (not committed)
npm run dev                                           # http://localhost:4000

# Frontend (second terminal)
cd website/frontend
npm install
npm run dev                                           # http://localhost:5173, /api is proxied to :4000
```

Test accounts (the same on every laptop): run `npm run seed:team` in `website/backend`. Founders (Heramb, Nilesh, Dipti,
Chaitnya) sign in as `name@founder.test` / `founder-test`; employees (Khuzaima, Siddhi, Sara, Arnav, Precious, Hitesh)
as `name@employee.test` / `employee-test`. These passwords are public, so the script refuses to run in production.

Other accounts are issued by a founder on the People page; there is no sign-up. Each person has a monthly budget
(₹4,000 for employees, ₹5,000 for founders by default) that a founder can change there.

On a new install, create the first founder account (it asks for the password without echoing it):

```bash
cd website/backend && npm run create-admin -- --email founder@company.com --name "Founder Name"
```

### AI reader (Gemini)

Set in `website/backend/.env` (never committed): `GEMINI_ENABLED=true`, `GEMINI_API_KEY=...` from
https://aistudio.google.com/apikey. `GEMINI_MODEL` may list several models, best first; when one model's daily quota is
used up the next one reads the bill. On the free tier Gemini 3 Flash allows only 20 readings a day per project, so a
paid key is needed for real use.

## Accuracy tests

`website/eval/` measures each reader field by field on public datasets, downloaded into `.eval-data/` (git-ignored,
never used for training):

```bash
cd website
node eval/download.js 50 30                                   # SROIE (research use) + CORD v2 (CC BY 4.0) receipts
node eval/download-invoices.js                                # Invoice Extraction Benchmark v1 (CC BY 4.0), 181 invoices
node eval/run.js local receipts                              # on-device reader
node --env-file=backend/.env eval/run.js gemini invoices sample   # AI reader, quota-friendly sample
```

## Production

One Node process serves both the API and the built React app:

```bash
cd website/frontend && npm ci && npm run build
cd ../backend && npm ci
NODE_ENV=production JWT_SECRET=... COOKIE_SECURE=true npm start      # serves ../frontend/dist and /api on PORT
```

Production needs `MONGODB_URI`. Put it behind HTTPS. Back up the MongoDB database (bill images are inside it).

## Checks

```bash
cd website/backend && npm run lint && npm test
cd website/frontend && npm run lint && npm test && npm run build
```

Backend tests run against a synthetic copy of the form (`test/fixtures/template.xlsx`); if the real template is present
in `templates/`, one more test fills it too.
