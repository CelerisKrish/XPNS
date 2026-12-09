# Decisions

Agreed with the company before building (December 2026).

| Topic | Decision |
| --- | --- |
| Name | XPNS |
| Users | ~10 staff, interns to founders. No sign-up: the founder issues each login (company email + own password) and can deactivate it. |
| Privacy | Employees see only their own expenses. The founder (admin) sees, filters, exports and approves everyone's. |
| Approval | The founder alone approves. The reporting manager's name is only printed on the form. |
| Workflow | Draft → Submitted → Approved / Rejected / Sent back → Paid. Only approved and paid bills go into the Excel. |
| Excel | The company's template, one file per employee per year, monthly sheets + Consolidated. No rows added. All form fields filled. |
| Row overflow | Option A: combine bills with the same date, category and vendor; warn when a month still exceeds 16 rows. All bills stay in the JSON. |
| Extra details | GST, currency, original amount, FX rate, trip, status, receipt link: in the JSON export, downloadable by employee and founder. |
| Month | A bill goes in the sheet of its bill date. |
| Mixed bills | Hotel bills with food are split into Hotel and Travel meals rows. |
| Currency | Multi-currency; converted at the bill-date rate, editable by the employee. |
| Cash advances | Recorded by the founder; shown as "Less Cash Advance". |
| Bills | Printed, kaccha, multilingual, UPI screenshots, and "no bill" entries. GST details captured for input tax credit. |
| Reading | Hybrid: on-device OCR first, kept only if every check passes; otherwise the cloud reader. The employee confirms before submitting. |
| Cloud reader | Gemini API, free tier only. Off by default (`GEMINI_ENABLED=false`) until the founder approves the free-tier data terms. Daily cap; key on the server only, in a Google Cloud project with billing disabled. |
| Platforms | Web app first; Android + iOS app next. Offline capture with later sync is a mobile-app requirement. |
| Web stack | React (Vite) frontend and Node.js (Express) backend, both in plain JavaScript (JSX on the frontend), in `website/frontend` and `website/backend`. |
| Money | Stored as integer paise; exchange rates as integer millionths; conversion rounds half-up. No floating point. |

## Open

- **Hosting** (and whether data must stay in India). Until then: local SQLite and local disk storage.
  When chosen: switch Kysely to its Postgres dialect (queries stay the same), move receipts to private object storage, set `COOKIE_SECURE=true`.
- **Founder's approval of Gemini free-tier terms.** Free-tier content may be used by Google to improve its products and reviewed by people.
- **Final Excel template.** Built and tested against the 2026 form. The filler finds columns by their header text, so small layout changes are tolerated.
- The template's "Less Cash Advance" cell is formatted with a `$` symbol; amounts are rupees. Fix in the template if wanted.
