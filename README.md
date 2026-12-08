# XPNS

Expense reimbursements for Celeris Venture Systems. Employees photograph or upload a bill, XPNS reads it,
they confirm the details, and the founder approves. XPNS then fills the company's reimbursement Excel
automatically and keeps every bill, with all its details, in a downloadable JSON file.

## What it does

- **Sign in only.** No sign-up: the founder creates each person's account with their company email and their own password.
- **Private by default.** Employees see only their own bills. The founder sees everyone's. Bill images are served only to their owner and the founder.
- **Read the bill.** Photo, upload, PDF or "no bill" (auto fares). Printed, kaccha and UPI screenshots.
- **Hybrid reading.** The bill is first read on the device (Tesseract.js). The reading is kept only if every check passes:
  total found, valid date, items + taxes add up, GSTIN check digit, CGST = SGST, text confidence. Otherwise the cloud reader
  (Gemini, free tier only) is tried, if it is switched on. The employee always confirms the fields before submitting.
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
| `api/` | FastAPI, SQLAlchemy 2, Pydantic v2, openpyxl. Auth, privacy rules, workflow, Excel and JSON exports. |
| `web/` | Next.js, TypeScript, Tailwind. Employee and founder screens, in-browser OCR. |
| `docs/` | Decisions and open questions. |

The mobile app (Android + iOS) comes next; it will use the same API.

## Run it locally

```bash
# API
cd api
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                                  # then set JWT_SECRET
# Put the company's reimbursement template at api/templates/reimbursement-template.xlsx (not committed)
python -m app.seed_demo                               # synthetic demo data (local only)
uvicorn app.main:app --reload --port 8000

# Web (second terminal)
cd web
npm install
npm run dev                                           # http://localhost:3000
```

Demo accounts (local demo data only, see `api/app/seed_demo.py`): `founder@xpns.test`, `asha@xpns.test`, `rohan@xpns.test`.

For a real deployment, create the founder's account instead of seeding:

```bash
cd api && python -m app.cli create-admin --email founder@company.com --name "Founder Name"
```

## Checks

```bash
cd api && ruff check . && mypy app && pytest
cd web && npm run lint && npx tsc --noEmit && npm run build
```
