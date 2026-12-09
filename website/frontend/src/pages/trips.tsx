import { Link } from "react-router";
import { useState, type SyntheticEvent } from "react";

import { useUser } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { PlusIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { formatDate, todayISO } from "@/lib/format";
import { PHASE_LABEL, tripDays, tripPhase, type TripPhase } from "@/lib/trip-dates";
import type { Trip } from "@/lib/types";

function TripCard({ trip }: { trip: Trip }) {
  const phase = tripPhase(trip);
  const days = tripDays(trip);
  const balance = Number(trip.total_inr) - Number(trip.advance_inr);
  return (
    <Link
      to={`/trips/${trip.id}`}
      className="group flex flex-col rounded-xl border border-line bg-surface shadow-card transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-raised"
    >
      <div className="flex-1 px-5 pb-4 pt-5">
        <p className={`text-[11px] font-medium uppercase tracking-[0.12em] ${phase === "now" ? "text-accent" : "text-subtle"}`}>
          {PHASE_LABEL[phase]}
        </p>
        <h2 className="mt-1.5 text-base font-semibold tracking-[-0.01em] group-hover:text-accent">{trip.name}</h2>
        <p className="mt-1 text-sm text-muted">
          {[trip.location, trip.project_client].filter(Boolean).join(" · ") || "No location or client set"}
        </p>
        <p className="mt-4 text-sm tabular">
          {formatDate(trip.start_date)} – {formatDate(trip.end_date)}
          <span className="text-subtle">
            {" "}
            · {days} {days === 1 ? "day" : "days"}
          </span>
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line border-t border-dashed border-line-strong/80 text-sm">
        <div className="px-5 py-3.5">
          <p className="text-xs text-muted">
            Spent · {trip.expense_count} {trip.expense_count === 1 ? "bill" : "bills"}
          </p>
          <p className="mt-0.5 font-semibold"><Money value={trip.total_inr} /></p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-muted">{Number(trip.advance_inr) > 0 ? (balance >= 0 ? "Company owes" : "To return") : "Advance"}</p>
          <p className="mt-0.5 font-semibold tabular">
            {Number(trip.advance_inr) > 0 ? <Money value={Math.abs(balance)} /> : <span className="font-normal text-subtle">None</span>}
          </p>
        </div>
      </div>
    </Link>
  );
}

export default function TripsPage() {
  const user = useUser();
  const [creating, setCreating] = useState(false);
  const { data, mutate } = useApi<Trip[]>(`/trips${query({ user_id: user.id })}`);
  const trips = data ?? null;
  const order: Record<TripPhase, number> = { now: 0, upcoming: 1, past: 2 };
  const sorted = trips ? [...trips].sort((a, b) => order[tripPhase(a)] - order[tripPhase(b)] || b.start_date.localeCompare(a.start_date)) : null;

  return (
    <div>
      <PageHeader
        title="Trips"
        description="One trip per site visit. Bills dated inside a trip are put on it automatically."
        actions={
          creating ? null : (
            <Button type="button" onClick={() => { setCreating(true); }}>
              <PlusIcon /> Create a trip
            </Button>
          )
        }
      />
      {creating ? (
        <TripForm
          onCancel={() => { setCreating(false); }}
          onCreated={async () => {
            setCreating(false);
            await mutate();
          }}
        />
      ) : null}
      {sorted === null ? (
        <Card>
          <Card><ListSkeleton rows={3} /></Card>
        </Card>
      ) : sorted.length === 0 ? (
        creating ? null : (
          <Card>
            <Empty
              title="No trips yet"
              action={
                <Button type="button" onClick={() => { setCreating(true); }}>
                  Create a trip
                </Button>
              }
            >
              Create one before your next site visit; its bills and cash advance stay together.
            </Empty>
          </Card>
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((t) => (
            <TripCard key={t.id} trip={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function TripForm({ onCreated, onCancel }: { onCreated: () => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState({
    name: "",
    project_client: "",
    location: "",
    start_date: todayISO(),
    end_date: todayISO(),
    purpose: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); };

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/trips", form);
      await onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the trip.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-8">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-base font-semibold tracking-[-0.01em]">New trip</h2>
        <p className="mt-0.5 text-sm text-muted">The project or client you enter fills that column for every bill on this trip.</p>
      </div>
      <form onSubmit={(e) => void submit(e)} className="grid gap-5 p-5 sm:grid-cols-2">
        <Field label="Trip name" hint="e.g. Pune client visit">
          <Input required maxLength={160} value={form.name} onChange={(e) => { set({ name: e.target.value }); }} autoFocus />
        </Field>
        <Field label="Project / client">
          <Input maxLength={160} value={form.project_client} onChange={(e) => { set({ project_client: e.target.value }); }} />
        </Field>
        <Field label="Location">
          <Input maxLength={160} value={form.location} onChange={(e) => { set({ location: e.target.value }); }} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <Input type="date" required value={form.start_date} onChange={(e) => { set({ start_date: e.target.value }); }} />
          </Field>
          <Field label="To">
            <Input type="date" required min={form.start_date} value={form.end_date} onChange={(e) => { set({ end_date: e.target.value }); }} />
          </Field>
        </div>
        <Field label="Purpose" className="sm:col-span-2">
          <Textarea rows={2} maxLength={1000} value={form.purpose} onChange={(e) => { set({ purpose: e.target.value }); }} />
        </Field>
        {error ? (
          <div className="sm:col-span-2">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" busy={busy}>
            Create trip
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
