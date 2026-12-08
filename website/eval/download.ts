/**
 * Downloads a sample of public receipt datasets with their ground truth, for local accuracy testing only.
 * Nothing here is committed or used for training: .eval-data/ is git-ignored.
 *
 *   SROIE (ICDAR 2019, research use): company, date and total of scanned receipts.
 *   CORD v2 (CC BY 4.0): restaurant receipts with line items and totals (Indonesian rupiah).
 *
 * Usage: npx tsx eval/download.ts [sroieCount] [cordCount]
 */
import fs from "node:fs";
import path from "node:path";

import { DATA_DIR, type Case } from "./common.ts";

interface Rows {
  rows: { row_idx: number; row: Record<string, unknown> }[];
}

async function rows(dataset: string, offset: number, length: number): Promise<Rows> {
  const url = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(dataset)}&config=default&split=test&offset=${offset}&length=${length}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${dataset}: HTTP ${res.status}`);
  return (await res.json()) as Rows;
}

async function save(url: string, file: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image: HTTP ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** Rupiah amounts like "60.000" or "1,250,000": digits only. */
const rupiah = (v: unknown) => Number(String(v ?? "").replace(/[^\d]/g, "")) || null;

async function sroie(count: number): Promise<Case[]> {
  const out: Case[] = [];
  for (let offset = 0; out.length < count; offset += 100) {
    const page = await rows("jsdnrs/ICDAR2019-SROIE", offset, Math.min(100, count - out.length));
    if (!page.rows.length) break;
    for (const { row_idx, row } of page.rows) {
      const e = row.entities as { company?: string; date?: string; total?: string };
      const image = `sroie-${row_idx}.jpg`;
      await save((row.image as { src: string }).src, path.join(DATA_DIR, image));
      out.push({
        id: `sroie-${row_idx}`,
        set: "sroie",
        image,
        vendor: e.company ?? null,
        date: e.date ?? null,
        total: e.total ? Number(e.total.replace(/[^\d.]/g, "")) : null,
        items: null,
      });
    }
  }
  return out;
}

interface CordItem { nm?: string; price?: string }

async function cord(count: number): Promise<Case[]> {
  const out: Case[] = [];
  for (let offset = 0; out.length < count; offset += 100) {
    const page = await rows("naver-clova-ix/cord-v2", offset, Math.min(100, count - out.length));
    if (!page.rows.length) break;
    for (const { row_idx, row } of page.rows) {
      const gt = (JSON.parse(String(row.ground_truth)) as { gt_parse: { menu?: CordItem | CordItem[]; total?: { total_price?: string } } }).gt_parse;
      const menu = gt.menu === undefined ? [] : Array.isArray(gt.menu) ? gt.menu : [gt.menu];
      const image = `cord-${row_idx}.jpg`;
      await save((row.image as { src: string }).src, path.join(DATA_DIR, image));
      out.push({
        id: `cord-${row_idx}`,
        set: "cord",
        image,
        vendor: null,
        date: null,
        total: rupiah(gt.total?.total_price),
        items: menu.map((m) => ({ description: m.nm ?? "", amount: rupiah(m.price) ?? 0 })),
      });
    }
  }
  return out;
}

const [sroieCount = 50, cordCount = 30] = process.argv.slice(2).map(Number);
fs.mkdirSync(DATA_DIR, { recursive: true });
const cases = [...(await sroie(sroieCount)), ...(await cord(cordCount))];
fs.writeFileSync(path.join(DATA_DIR, "cases.json"), JSON.stringify(cases, null, 1));
const bytes = fs.readdirSync(DATA_DIR).reduce((sum, f) => sum + fs.statSync(path.join(DATA_DIR, f)).size, 0);
console.log(`Saved ${cases.length} receipts (${(bytes / 1e6).toFixed(1)} MB) to ${DATA_DIR}`);
