"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { formatDate, formatINR, todayISO } from "@/lib/format";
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
  if (!trip) return <Empty title="Loading…" />;

  const mine = trip.user_id === user.id;
  const balance = Number(trip.total_inr) - Number(trip.advance_inr);

  return (
    <div>
      <PageHeader
        title={trip.name}
        description={`${formatDate(trip.start_date)} – ${formatDate(trip.end_date)}${trip.location ? ` · ${trip.location}` : ""}${
          !mine ? ` · ${trip.owner_name}` : ""
        }`}
        actions={
          mine ? (
            <Link href={`/expenses/new?trip=${trip.id}`}>
              <Button type="button">Add a bill to this trip</Button>
            </Link>
          ) : null
        }
      />

      <Card className="mb-6 grid grid-cols-1 divide-line sm:grid-cols-3 sm:divide-x">
        <div className="px-5 py-4">
          <p className="text-xs text-muted">Spent on this trip</p>
          <p className="mt-1 text-lg font-semibold tabular">{formatINR(trip.total_inr)}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-muted">Cash advance received</p>
          <p className="mt-1 text-lg font-semibold tabular">{formatINR(trip.advance_inr)}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-muted">{balance >= 0 ? "Company owes" : "To return to the company"}</p>
          <p className="mt-1 text-lg font-semibold tabular">{formatINR(Math.abs(balance))}</p>
        </div>
      </Card>

      {trip.project_client || trip.purpose ? (
        <p className="mb-4 text-sm text-muted">
          {trip.project_client ? <>Project / client: {trip.project_client}. </> : null}
          {trip.purpose}
        </p>
      ) : null}

      <Card className="mb-6">
        {expenses.length === 0 ? <Empty title="No bills on this trip yet" /> : <ExpenseTable expenses={expenses} />}
      </Card>

      <h2 className="mb-2 text-sm font-medium">Cash advances</h2>
      <Card className="mb-4">
        {advances.length === 0 ? (
          <Empty title="No advances recorded" />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {advances.map((a) => (
              <li key={a.id} className="flex items-center justify-between px-5 py-3">
                <span>
                  {formatDate(a.given_on)}
                  {a.note ? <span className="text-muted"> · {a.note}</span> : null}
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular">{formatINR(a.amount_inr)}</span>
                  {user.role === "admin" ? (
                    <Button
                      type="button"
                      variant="ghost"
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api.post("/advances", { user_id: trip.user_id, trip_id: trip.id, amount_inr: amount, given_on: givenOn, note });
      setAmount("");
      setNote("");
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record the advance.");
    }
  }

  return (
    <Card className="p-5">
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end">
        <Field label="Advance (₹)">
          <Input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Given on">
          <Input type="date" required value={givenOn} onChange={(e) => setGivenOn(e.target.value)} />
        </Field>
        <Field label="Note">
          <Input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Button type="submit">Record advance</Button>
        {error ? (
          <div className="sm:col-span-4">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}
      </form>
      <p className="mt-2 text-xs text-muted">Shown as “Less Cash Advance” in the month it was given.</p>
    </Card>
  );
}
