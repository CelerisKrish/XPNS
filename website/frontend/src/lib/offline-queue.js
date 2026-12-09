/**
 * IndexedDB offline queue for capturing bills on phones without connectivity
 * and syncing them automatically once back online.
 */
import { api } from "@/lib/api";

const DB_NAME = "xpns-offline";
const STORE_NAME = "bills";
const DB_VERSION = 1;

function openQueueDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("Offline storage is not available in this browser."));
            return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME))
                db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("Could not open offline storage."));
    });
}

export async function listOfflineBills() {
    try {
        const db = await openQueueDb();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, "readonly");
            const req = tx.objectStore(STORE_NAME).getAll();
            req.onsuccess = () => resolve(req.result ?? []);
            req.onerror = () => reject(req.error);
        });
    }
    catch {
        return [];
    }
}

export async function queueOfflineBill(entry) {
    const db = await openQueueDb();
    return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const req = tx.objectStore(STORE_NAME).add({
            ...entry,
            queued_at: new Date().toISOString(),
        });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("Could not save offline."));
    });
}

export async function removeOfflineBill(id) {
    const db = await openQueueDb();
    return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const req = tx.objectStore(STORE_NAME).delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error("Could not remove offline bill."));
    });
}

export async function syncOfflineBills(onProgress) {
    const queued = await listOfflineBills();
    if (queued.length === 0)
        return { synced: 0, skipped: 0, failed: 0 };

    let synced = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < queued.length; i++) {
        const item = queued[i];
        onProgress?.(i + 1, queued.length, item.fileName);
        try {
            const form = new FormData();
            form.append("file", item.file, item.fileName);
            const receipt = await api.post("/receipts", form);
            if (receipt.duplicate_warning) {
                await removeOfflineBill(item.id);
                skipped++;
                continue;
            }
            let extraction = {};
            let source = "manual";
            let gate = null;
            try {
                const extracted = await api.post(`/receipts/${receipt.id}/extract`);
                extraction = extracted.extraction ?? {};
                source = extracted.source ?? "manual";
                gate = extracted.gate ?? null;
            }
            catch {
                // Keep manual fallback if extraction fails
            }

            const paidTo = item.paid_to?.trim() || extraction.vendor || "Unknown vendor";
            const billDate = item.bill_date || extraction.bill_date || new Date().toISOString().slice(0, 10);
            const category = item.category || extraction.suggested_category || "other";
            const amount = item.amount || extraction.total || "1.00";
            const currency = (item.currency || extraction.currency || "INR").toUpperCase();
            const lineItems = Array.isArray(extraction.line_items) ? extraction.line_items : [];
            const summary = lineItems.map((l) => l.description).filter(Boolean).join(", ").slice(0, 200);

            await api.post("/expenses", {
                trip_name: item.trip_name.trim(),
                receipt_id: receipt.id,
                bill_date: billDate,
                paid_to: paidTo,
                project_client: item.project_client.trim(),
                bill_available: true,
                currency,
                fx_rate: "1",
                payment_mode: extraction.payment_mode ?? "",
                invoice_number: extraction.invoice_number ?? "",
                gstin: extraction.gstin ?? "",
                cgst: extraction.cgst ?? null,
                sgst: extraction.sgst ?? null,
                igst: extraction.igst ?? null,
                extraction: { ...extraction, source, checks: gate?.checks ?? [] },
                extraction_source: source,
                lines: [{ category, amount_original: amount, description: summary }],
                submit: false,
            });
            await removeOfflineBill(item.id);
            synced++;
        }
        catch {
            failed++;
        }
    }

    return { synced, skipped, failed };
}
