import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, download, query } from "@/lib/api";
import type { User } from "@/lib/types";

const thisYear = new Date().getFullYear();
const YEARS = [thisYear, thisYear - 1, thisYear - 2];

/** Excel (the company form) and JSON (every bill with all extracted details) downloads. */
export function DownloadPanel({ people }: { people?: User[] }) {
  const [year, setYear] = useState(thisYear);
  const [person, setPerson] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [messages, setMessages] = useState<{ tone: "error" | "warning" | "success"; text: string }[]>([]);
  const [busy, setBusy] = useState<"excel" | "json" | null>(null);

  async function run(kind: "excel" | "json") {
    setBusy(kind);
    setMessages([]);
    try {
      const userId = person ? Number(person) : undefined;
      const warnings =
        kind === "excel"
          ? await download(`/exports/excel${query({ year, user_id: userId })}`, `Reimbursement-${year}.xlsx`)
          : await download(
              `/exports/json${query({ year: month ? undefined : year, month: month ? `${year}-${month}` : undefined, user_id: userId })}`,
              `XPNS-expenses-${year}.json`,
            );
      setMessages(
        warnings.length ? warnings.map((text) => ({ tone: "warning" as const, text })) : [{ tone: "success", text: "Downloaded." }],
      );
    } catch (err) {
      setMessages([{ tone: "error", text: err instanceof ApiError ? err.message : "Download failed." }]);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-5 p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {people ? (
          <Field label="Person">
            <Select value={person} onChange={(e) => { setPerson(e.target.value); }} required>
              <option value="">Choose a person</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                  {p.is_active ? "" : " (deactivated)"}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Year">
          <Select value={year} onChange={(e) => { setYear(Number(e.target.value)); }}>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </Field>
        <Field label="Month (JSON only)" hint="Leave empty for the whole year.">
          <Select value={month} onChange={(e) => { setMonth(e.target.value); }}>
            <option value="">Whole year</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={String(i + 1).padStart(2, "0")}>
                {new Date(2000, i, 1).toLocaleDateString("en-IN", { month: "long" })}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" busy={busy === "excel"} disabled={(people && !person) || busy !== null} onClick={() => void run("excel")}>
          Download Excel
        </Button>
        <Button
          type="button"
          variant="secondary"
          busy={busy === "json"}
          disabled={(people && !person) || busy !== null}
          onClick={() => void run("json")}
        >
          Download JSON
        </Button>
      </div>
      <p className="text-xs text-muted">
        The Excel is the company reimbursement form, filled with approved and paid bills. The JSON has every bill and
        all its details: GST, currency, trip, status and how it was read.
      </p>
      {messages.map((m) => (
        <Notice key={m.text} tone={m.tone}>
          {m.text}
        </Notice>
      ))}
    </Card>
  );
}
