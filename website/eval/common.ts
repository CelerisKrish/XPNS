import path from "node:path";
import { fileURLToPath } from "node:url";

export const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.eval-data");

/** One test document and its correct answers (null or missing where the dataset has no label). */
export interface Case {
  id: string;
  set: "sroie" | "cord" | "invoices";
  /** Kind of document within the set, e.g. photo, handwritten, scan. */
  group?: string;
  /** File name inside DATA_DIR: JPEG, PNG or PDF. */
  image: string;
  vendor: string | null;
  date: string | null;
  total: number | null;
  items: { description: string; amount: number }[] | null;
  invoice_number?: string | null;
  subtotal?: number | null;
  currency?: string | null;
}
