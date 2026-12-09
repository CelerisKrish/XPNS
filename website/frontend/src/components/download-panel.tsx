import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { DownloadIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { ApiError, download, query } from "@/lib/api";
import type { User } from "@/lib/types";

const thisYear = new Date().getFullYear();
const YEARS = [thisYear, thisYear - 1, thisYear - 2];

function FileTile({
  art,
  name,
  title,
  text,
  action,
}: {
  art: ReactNode;
  name: string;
  title: string;
  text: string;
  action: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-start gap-4">
        <div className="shrink-0">{art}</div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold tracking-[-0.01em]">{title}</p>
          <p className="mt-0.5 truncate font-mono text-xs text-subtle">{name}</p>
        </div>
      </div>
      <p className="mt-4 flex-1 text-sm leading-relaxed text-muted">{text}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}

const SheetArt = (
  <svg width="44" height="52" viewBox="0 0 44 52" aria-hidden="true">
    <path d="M4 2h26l10 10v38H4z" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M30 2v10h10" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" strokeLinejoin="round" />
    <rect x="10" y="20" width="24" height="22" rx="1.5" fill="#e6f0ea" stroke="#2f7d5a" strokeWidth="1.2" />
    <path d="M10 27.3h24M10 34.6h24M18 20v22" stroke="#2f7d5a" strokeWidth="1.2" />
  </svg>
);

const JsonArt = (
  <svg width="44" height="52" viewBox="0 0 44 52" aria-hidden="true">
    <path d="M4 2h26l10 10v38H4z" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M30 2v10h10" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" strokeLinejoin="round" />
    <text x="22" y="37" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--accent)" fontFamily="Geist Mono Variable, monospace">
      {"{ }"}
    </text>
  </svg>
);

/** Excel (the company form) and JSON (every bill with all extracted details) downloads. */
export function DownloadPanel({ people }: { people?: User[] }) {
  const toast = useToast();
  const [year, setYear] = useState(thisYear);
  const [person, setPerson] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [messages, setMessages] = useState<{ tone: "error" | "warning"; text: string }[]>([]);
  const [busy, setBusy] = useState<"excel" | "json" | null>(null);

  async function run(kind: "excel" | "json") {
    setBusy(kind);
    setMessages([]);
    try {
      const userId = person ? Number(person) : undefined;
      const warnings =
        kind === "excel"
          ? await download(`/exports/excel${query({ year, user_id: userId })}`, `Reimbursement-${String(year)}.xlsx`)
          : await download(
              `/exports/json${query({ year: month ? undefined : year, month: month ? `${String(year)}-${month}` : undefined, user_id: userId })}`,
              `XPNS-expenses-${String(year)}.json`,
            );
      if (warnings.length) setMessages(warnings.map((text) => ({ tone: "warning" as const, text })));
      else toast(kind === "excel" ? "Excel downloaded." : "JSON downloaded.");
    } catch (err) {
      setMessages([{ tone: "error", text: err instanceof ApiError ? err.message : "Download failed." }]);
    } finally {
      setBusy(null);
    }
  }

  const blocked = Boolean(people && !person) || busy !== null;
  const who = people?.find((p) => String(p.id) === person)?.full_name.split(" ")[0];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="What to download" description="The Excel covers a whole year; the JSON can be one month." />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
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
        <Field label="Month (JSON only)">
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
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <FileTile
          art={SheetArt}
          title="Reimbursement form"
          name={`Reimbursement Form_Celeris Ventures_${String(year)}${who ? `_${who}` : ""}.xlsx`}
          text="The company's own Excel, one sheet per month, filled with approved and paid bills. Ready to hand to accounts."
          action={
            <Button type="button" busy={busy === "excel"} disabled={blocked} onClick={() => void run("excel")}>
              <DownloadIcon width={16} height={16} />
              Download Excel
            </Button>
          }
        />
        <FileTile
          art={JsonArt}
          title="Every detail"
          name={`XPNS-expenses-${String(year)}${month ? `-${month}` : ""}.json`}
          text="Every bill with everything read from it: GST, currency, trip, status and how it was read. For audits and records."
          action={
            <Button type="button" variant="secondary" busy={busy === "json"} disabled={blocked} onClick={() => void run("json")}>
              <DownloadIcon width={16} height={16} />
              Download JSON
            </Button>
          }
        />
      </div>

      {messages.map((m) => (
        <Notice key={m.text} tone={m.tone}>
          {m.text}
        </Notice>
      ))}
    </div>
  );
}
