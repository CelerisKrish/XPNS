/**
 * Downloads the Invoice Extraction Benchmark v1 (drew-ipp, CC BY 4.0): 181 synthetic invoices as
 * digital PDFs, scans, damaged phone photos and handwritten invoice books, with answer keys.
 * For local accuracy testing only; .eval-data/ is git-ignored.
 *
 * Usage: npx tsx eval/download-invoices.ts
 */
import fs from "node:fs";
import path from "node:path";

import { DATA_DIR, type Case } from "./common.ts";

const BASE = "https://huggingface.co/datasets/drew-ipp/invoice-extraction-benchmark/resolve/main/corpus/v1";
const DIR = path.join(DATA_DIR, "invoices");

interface Row {
  file_name: string;
  doc_id: string;
  category: string;
  expected: {
    vendor_name: string | null;
    invoice_number: string | null;
    invoice_date: string | null;
    currency: string | null;
    subtotal: number | null;
    total: number | null;
    lines: { description: string; amount: number }[] | null;
  };
}

const res = await fetch(`${BASE}/metadata.jsonl`);
if (!res.ok) throw new Error(`metadata: HTTP ${res.status}`);
const rows = (await res.text())
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as Row);

fs.mkdirSync(DIR, { recursive: true });
const cases: Case[] = [];
for (const row of rows) {
  const image = path.posix.join("invoices", path.posix.basename(row.file_name));
  const target = path.join(DATA_DIR, image);
  if (!fs.existsSync(target)) {
    const file = await fetch(`${BASE}/${row.file_name}`);
    if (!file.ok) throw new Error(`${row.doc_id}: HTTP ${file.status}`);
    fs.writeFileSync(target, Buffer.from(await file.arrayBuffer()));
  }
  const e = row.expected;
  cases.push({
    id: row.doc_id,
    set: "invoices",
    group: row.category,
    image,
    vendor: e.vendor_name,
    date: e.invoice_date,
    total: e.total,
    items: e.lines?.length ? e.lines.map((l) => ({ description: l.description, amount: l.amount })) : null,
    invoice_number: e.invoice_number,
    subtotal: e.subtotal,
    currency: e.currency,
  });
}
fs.writeFileSync(path.join(DATA_DIR, "invoices.json"), JSON.stringify(cases, null, 1));
const bytes = fs.readdirSync(DIR).reduce((sum, f) => sum + fs.statSync(path.join(DIR, f)).size, 0);
console.log(`Saved ${cases.length} invoices (${(bytes / 1e6).toFixed(1)} MB) to ${DIR}`);
