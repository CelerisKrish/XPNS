/**
 * Measures how accurately each reader extracts bills, field by field, on the downloaded datasets.
 *
 *   npx tsx eval/run.ts <local|gemini> <receipts|invoices> [limit|sample]
 *
 *   local   on-device reading: Tesseract + XPNS parser for images, the PDF text layer for PDFs
 *   gemini  the AI reader; run with --env-file=backend/.env so GEMINI_API_KEY is set
 *   sample  invoices only: every photo, handwritten and scanned invoice plus 4 of each other kind,
 *           to stay inside the free-tier daily quota
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { requestExtraction } from "../backend/src/services/gemini-request.ts";
import { pdfText } from "../backend/src/services/pdf.ts";
import { findDate, parseBillText } from "../frontend/src/lib/ocr/parse.ts";
import { DATA_DIR, type Case } from "./common.ts";

interface Prediction {
  vendor: string | null;
  bill_date: string | null;
  invoice_number: string | null;
  total: string | null;
  subtotal: string | null;
  currency: string | null;
  line_items: { amount: string | null }[];
}

const engine = process.argv[2] === "gemini" ? "gemini" : "local";
const set = process.argv[3] === "invoices" ? "invoices" : "receipts";
const option = process.argv[4];

let cases = JSON.parse(fs.readFileSync(path.join(DATA_DIR, set === "invoices" ? "invoices.json" : "cases.json"), "utf8")) as Case[];
if (option === "sample") {
  const seen = new Map<string, number>();
  cases = cases.filter((c) => {
    const n = (seen.get(c.group ?? "") ?? 0) + 1;
    seen.set(c.group ?? "", n);
    return ["photo", "handwritten", "scan"].includes(c.group ?? "") || n <= 4;
  });
} else if (option) {
  cases = cases.slice(0, Number(option));
}

const mimeOf = (file: string) =>
  file.endsWith(".pdf") ? "application/pdf" : file.endsWith(".png") ? "image/png" : "image/jpeg";

// ---- readers -------------------------------------------------------------------------------

type Reader = (data: Buffer, mime: string) => Promise<Prediction>;

async function localReader(): Promise<{ read: Reader; close: () => Promise<void> }> {
  const require = createRequire(path.resolve(import.meta.dirname, "../frontend/package.json"));
  const { createWorker } = require("tesseract.js") as typeof import("tesseract.js");
  const worker = await createWorker("eng", 1, { cachePath: DATA_DIR });
  return {
    read: async (data, mime) => {
      if (mime === "application/pdf") {
        // The app reads a digital PDF's own text; a scanned PDF would go to OCR in the browser.
        return parseBillText((await pdfText(data)) ?? "");
      }
      return parseBillText((await worker.recognize(data)).data.text);
    },
    close: async () => { await worker.terminate(); },
  };
}

function geminiReader(): { read: Reader; close: () => Promise<void> } {
  const key = process.env.GEMINI_API_KEY ?? "";
  const model = (process.env.GEMINI_MODEL ?? "gemini-3-flash-preview").split(",")[0]?.trim() ?? "";
  if (!key) throw new Error("Set GEMINI_API_KEY in website/backend/.env first.");
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    read: async (data, mime) => {
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await requestExtraction(data, mime, key, model);
          await pause(6500); // free tier: about 10 requests a minute
          return result;
        } catch (err) {
          if (attempt >= 3) throw err;
          await pause(30_000);
        }
      }
    },
    close: async () => {},
  };
}

// ---- scoring -------------------------------------------------------------------------------

const LEGAL_FORMS = /\b(INC|LLC|LTD|LIMITED|PTY|CO|COMPANY|CORP|CORPORATION|GMBH|BV|SA|SARL|PLC|PVT|PRIVATE|SDN|BHD|CC)\b\.?/g;
const squash = (s: string) => s.toUpperCase().replace(/&/g, "AND").replace(LEGAL_FORMS, "").replace(/[^A-Z0-9]/g, "");
const invoiceKey = (s: string) => s.toUpperCase().replace(/^(INVOICE|INV|NO|NUMBER|#|:|\s)+/g, "").replace(/[^A-Z0-9]/g, "");

function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0] ?? 0;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = d[j] ?? 0;
      d[j] = Math.min((d[j] ?? 0) + 1, (d[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return 1 - (d[b.length] ?? 0) / Math.max(a.length, b.length);
}

/** CORD prices are rupiah written "60.000"; a reader may return 60000 or 60. Others: exact to the cent. */
function sameAmount(predicted: string | null, truth: number, set: Case["set"]): boolean {
  if (predicted === null) return false;
  const n = Number(predicted);
  if (set !== "cord") return Math.abs(n - Math.abs(truth)) < 0.005;
  return Math.round(n) === truth || Math.round(n * 1000) === truth;
}

function itemsF1(predicted: Prediction["line_items"], truth: number[], set: Case["set"]): number {
  const left = [...truth];
  let hits = 0;
  for (const item of predicted) {
    const i = left.findIndex((t) => sameAmount(item.amount, t, set));
    if (i >= 0) {
      hits++;
      left.splice(i, 1);
    }
  }
  const precision = predicted.length ? hits / predicted.length : 0;
  const recall = truth.length ? hits / truth.length : 1;
  return precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
}

// ---- run -----------------------------------------------------------------------------------

const tally = new Map<string, { right: number; of: number }>();
const mark = (field: string, ok: boolean) => {
  const t = tally.get(field) ?? { right: 0, of: 0 };
  t.of++;
  if (ok) t.right++;
  tally.set(field, t);
};
const byGroup = new Map<string, { right: number; of: number }>();
let f1Sum = 0;
let f1Count = 0;
const results: unknown[] = [];

const reader = engine === "gemini" ? geminiReader() : await localReader();
const started = Date.now();
let failuresInARow = 0;
for (const [n, c] of cases.entries()) {
  process.stdout.write(`\r${n + 1}/${cases.length}`);
  let p: Prediction;
  try {
    p = await reader.read(fs.readFileSync(path.join(DATA_DIR, c.image)), mimeOf(c.image));
    failuresInARow = 0;
  } catch (err) {
    console.error(`\n${c.id}: ${(err as Error).message}`);
    // Three failures in a row usually means a daily quota: stop and score what was read.
    if (++failuresInARow >= 3) {
      console.error("Stopping: the reader failed three times in a row.");
      break;
    }
    continue;
  }
  const row: Record<string, unknown> = { id: c.id, group: c.group ?? c.set };
  const key: boolean[] = [];
  const field = (name: string, ok: boolean, predicted: unknown, truth: unknown, isKey = true) => {
    mark(name, ok);
    if (isKey) key.push(ok);
    row[name] = ok ? "ok" : [predicted, truth];
  };

  if (c.vendor) {
    const s = similarity(squash(p.vendor ?? ""), squash(c.vendor));
    field("vendor", s >= 0.9, p.vendor, c.vendor);
  }
  if (c.invoice_number) field("invoice number", invoiceKey(p.invoice_number ?? "") === invoiceKey(c.invoice_number), p.invoice_number, c.invoice_number);
  const date = c.date ? findDate(c.date) : null;
  if (date) field("date", p.bill_date === date, p.bill_date, date);
  if (c.total !== null) field(c.set === "cord" ? "total (rupiah)" : "total", sameAmount(p.total, c.total, c.set), p.total, c.total);
  if (c.subtotal != null) field("subtotal", sameAmount(p.subtotal, c.subtotal, c.set), p.subtotal, c.subtotal, false);
  if (c.currency) field("currency", (p.currency ?? "") === c.currency, p.currency, c.currency, false);
  if (c.items?.length) {
    const f1 = itemsF1(p.line_items, c.items.map((i) => i.amount), c.set);
    f1Sum += f1;
    f1Count++;
    row.items_f1 = Number(f1.toFixed(2));
  }
  const group = c.group ?? c.set;
  const g = byGroup.get(group) ?? { right: 0, of: 0 };
  g.of++;
  if (key.every(Boolean)) g.right++;
  byGroup.set(group, g);
  results.push(row);
}
await reader.close();

const pct = (right: number, of: number) => `${((100 * right) / of).toFixed(1).padStart(5)}%  (${right}/${of})`;
const read = [...byGroup.values()].reduce((s, g) => s + g.of, 0);
console.log(`\n\n${engine} reader, ${set}: ${read} documents, ${((Date.now() - started) / 1000 / Math.max(read, 1)).toFixed(1)} s each`);
console.log("Field accuracy");
for (const [name, t] of tally) console.log(`  ${name.padEnd(18)} ${pct(t.right, t.of)}`);
if (f1Count) console.log(`  ${"line items (F1)".padEnd(18)} ${((100 * f1Sum) / f1Count).toFixed(1).padStart(5)}%`);
console.log("Documents with every key field right (vendor, number, date, total)");
for (const [name, g] of byGroup) console.log(`  ${name.padEnd(18)} ${pct(g.right, g.of)}`);
fs.writeFileSync(path.join(DATA_DIR, `results-${engine}-${set}.json`), JSON.stringify(results, null, 1));
