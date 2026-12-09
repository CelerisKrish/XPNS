import { useParams } from "react-router";
import { useState, type SyntheticEvent } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button, ButtonLink } from "@/components/ui/button";
import { BackLink, Card, CardHeader, Detail, Details, Empty, PageHeader, SectionHeading, Stat, StatRow } from "@/components/ui/card";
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
      <PageHeader
        eyebrow={<BackLink to="/trips">Trips · {PHASE_LABEL[tripPhase(trip)]}</BackLink>}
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

      <StatRow>
        <Stat
          primary
          label="Spent on this trip"
          value={<Money value={trip.total_inr} />}
          detail={`${String(trip.expense_count)} ${trip.expense_count === 1 ? "bill" : "bills"}`}
        />
        <Stat label="Cash advance received" value={<Money value={trip.advance_inr} />} />
        <Stat label={balance >= 0 ? "Company owes" : "To return to the company"} value={<Money value={Math.abs(balance)} />} />
      </StatRow>

      {trip.project_client || trip.purpose ? (
        <Card>
          <Details>
            {trip.project_client ? <Detail label="Project / client">{trip.project_client}</Detail> : null}
            {trip.purpose ? <Detail label="Purpose">{trip.purpose}</Detail> : null}
          </Details>
        </Card>
      ) : null}

      <SectionHeading title="Bills" action={expenses.length ? `${String(expenses.length)} on this trip` : undefined} />
      <Card className="overflow-hidden">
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

      <SectionHeading title="Cash advances" action={advances.length ? formatINR(trip.advance_inr) : undefined} />
      <Card className="mb-4 overflow-hidden">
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
    <Card>
      <CardHeader title="Record an advance" description="Shown as “Less Cash Advance” in the month it was given." />
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 p-5 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end">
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
    </Card>
  );
}
