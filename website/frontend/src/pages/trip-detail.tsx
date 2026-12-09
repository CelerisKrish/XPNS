import { Link, useParams } from "react-router";
import { useState, type ReactNode, type SyntheticEvent } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { PlusIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { formatDate, formatINR, todayISO } from "@/lib/format";
import { PHASE_LABEL, tripDays, tripPhase } from "@/lib/trip-dates";
import type { Advance, Expense, Trip } from "@/lib/types";

function Figure({ label, value, strong = false, className = "" }: { label: string; value: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={`px-5 py-5 ${className}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-2 font-semibold tracking-[-0.03em] ${strong ? "text-[30px] text-accent" : "text-[22px]"}`}>{value}</p>
    </div>
  );
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-base font-semibold tracking-[-0.01em]">{title}</h2>
      {detail ? <span className="text-sm text-muted tabular">{detail}</span> : null}
    </div>
  );
}

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const user = useUser();
  const tripQuery = useApi<Trip>(`/trips/${id}`);
  const trip = tripQuery.data ?? null;
  const scope = trip ? query({ trip_id: trip.id, user_id: trip.user_id }) : null;
  const expenseQuery = useApi<Expense[]>(scope ? `/expenses${scope}` : null);
  const advanceQuery = useApi<Advance[]>(scope ? `/advances${scope}` : null);
  const expenses = expenseQuery.data ?? [];
  const advances = advanceQuery.data ?? [];
  const load = async () => {
    await Promise.all([tripQuery.mutate(), expenseQuery.mutate(), advanceQuery.mutate()]);
  };

  if (tripQuery.error) return <Notice tone="error">{tripQuery.error instanceof ApiError ? tripQuery.error.message : "Could not load this trip."}</Notice>;
  if (!trip) return <Card><ListSkeleton rows={3} /></Card>;

  const mine = trip.user_id === user.id;
  const balance = Number(trip.total_inr) - Number(trip.advance_inr);
  const days = tripDays(trip);
  const details = [
    `${formatDate(trip.start_date)} – ${formatDate(trip.end_date)} (${days} ${days === 1 ? "day" : "days"})`,
    trip.location,
    !mine ? trip.owner_name : "",
  ].filter(Boolean);

  return (
    <div>
      <Link to="/trips" className="mb-4 inline-block text-sm text-muted hover:text-foreground">
        ← All trips
      </Link>
      <PageHeader
        eyebrow={PHASE_LABEL[tripPhase(trip)]}
        title={trip.name}
        description={details.join(" · ")}
        actions={
          mine ? (
            <ButtonLink to={`/expenses/new?trip=${trip.id}`}>
              <PlusIcon /> Add a bill
            </ButtonLink>
          ) : null
        }
      />

      <Card className="mb-8 grid grid-cols-2 sm:grid-cols-3">
        <Figure label={`Spent · ${trip.expense_count} ${trip.expense_count === 1 ? "bill" : "bills"}`} value={<Money value={trip.total_inr} />} strong className="col-span-2 border-b border-line sm:col-span-1 sm:border-b-0" />
        <Figure label="Cash advance received" value={<Money value={trip.advance_inr} />} className="sm:border-l sm:border-line" />
        <Figure label={balance >= 0 ? "Company owes" : "To return to the company"} value={<Money value={Math.abs(balance)} />} className="border-l border-line" />
      </Card>

      {trip.project_client || trip.purpose ? (
        <dl className="mb-8 grid gap-4 rounded-xl border border-line bg-surface/60 p-5 text-sm sm:grid-cols-[180px_1fr]">
          {trip.project_client ? (
            <>
              <dt className="text-muted">Project / client</dt>
              <dd className="font-medium">{trip.project_client}</dd>
            </>
          ) : null}
          {trip.purpose ? (
            <>
              <dt className="text-muted">Purpose</dt>
              <dd>{trip.purpose}</dd>
            </>
          ) : null}
        </dl>
      ) : null}

      <SectionTitle title="Bills" detail={expenses.length ? `${expenses.length} on this trip` : undefined} />
      <Card className="mb-10">
        {expenses.length === 0 ? (
          <Empty
            title="No bills on this trip yet"
            action={mine ? <ButtonLink to={`/expenses/new?trip=${trip.id}`}>Add a bill</ButtonLink> : undefined}
          >
            Bills dated between {formatDate(trip.start_date)} and {formatDate(trip.end_date)} are added here automatically.
          </Empty>
        ) : (
          <ExpenseTable expenses={expenses} />
        )}
      </Card>

      <SectionTitle title="Cash advances" detail={advances.length ? formatINR(trip.advance_inr) : undefined} />
      <Card className="mb-4">
        {advances.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">No advance recorded for this trip.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {advances.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <span>
                  <span className="tabular">{formatDate(a.given_on)}</span>
                  {a.note ? <span className="text-muted"> · {a.note}</span> : null}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium"><Money value={a.amount_inr} /></span>
                  {user.role === "admin" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-8 px-2.5"
                      onClick={async () => {
                        if (!window.confirm("Remove this advance?")) return;
                        await api.del(`/advances/${a.id}`);
                        await load();
                      }}
                    >
                      Remove
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {user.role === "admin" ? <AdvanceForm trip={trip} onSaved={load} /> : null}
    </div>
  );
}

function AdvanceForm({ trip, onSaved }: { trip: Trip; onSaved: () => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [givenOn, setGivenOn] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/advances", { user_id: trip.user_id, trip_id: trip.id, amount_inr: amount, given_on: givenOn, note });
      setAmount("");
      setNote("");
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record the advance.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <p className="mb-4 text-sm font-medium">Record an advance</p>
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end">
        <Field label="Amount (₹)">
          <Input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => { setAmount(e.target.value); }} />
        </Field>
        <Field label="Given on">
          <Input type="date" required value={givenOn} onChange={(e) => { setGivenOn(e.target.value); }} />
        </Field>
        <Field label="Note">
          <Input maxLength={200} value={note} onChange={(e) => { setNote(e.target.value); }} />
        </Field>
        <Button type="submit" variant="secondary" busy={busy}>
          Record
        </Button>
        {error ? (
          <div className="sm:col-span-4">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}
      </form>
      <p className="mt-3 text-xs text-muted">Shown as “Less Cash Advance” in the month it was given.</p>
    </Card>
  );
}
