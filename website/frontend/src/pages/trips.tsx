import { Link } from "react-router";
import { useState, type SyntheticEvent } from "react";

import { useUser } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { formatDate, formatINR, todayISO } from "@/lib/format";
import type { Trip } from "@/lib/types";

export default function TripsPage() {
  const user = useUser();
  const [creating, setCreating] = useState(false);
  const { data, mutate } = useApi<Trip[]>(`/trips${query({ user_id: user.id })}`);
  const trips = data ?? null;
  const load = async () => {
    await mutate();
  };

  return (
    <div>
      <PageHeader
        title="Trips"
        description="Create a trip for each site visit, then add its bills to it."
        actions={
          <Button type="button" onClick={() => { setCreating((c) => !c); }}>
            {creating ? "Close" : "Create a trip"}
          </Button>
        }
      />
      {creating ? (
        <TripForm
          onCreated={async () => {
            setCreating(false);
            await load();
          }}
        />
      ) : null}
      <Card>
        {trips === null ? (
          <Empty title="Loading…" />
        ) : trips.length === 0 ? (
          <Empty title="No trips yet">Create one before your next site visit.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {trips.map((t) => (
              <li key={t.id}>
                <Link to={`/trips/${t.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-background/60">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="text-sm text-muted">
                      {formatDate(t.start_date)} – {formatDate(t.end_date)}
                      {t.location ? ` · ${t.location}` : ""}
                      {t.project_client ? ` · ${t.project_client}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium tabular">{formatINR(t.total_inr)}</p>
                    <p className="text-muted">
                      {t.expense_count} {t.expense_count === 1 ? "bill" : "bills"}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function TripForm({ onCreated }: { onCreated: () => Promise<void> }) {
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
    <Card className="mb-6 p-5">
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Trip name" hint="e.g. Pune client visit">
          <Input required maxLength={160} value={form.name} onChange={(e) => { set({ name: e.target.value }); }} autoFocus />
        </Field>
        <Field label="Project / client" hint="Fills the Project / Client column for this trip's bills.">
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
        <div className="sm:col-span-2">
          <Button type="submit" busy={busy}>
            Create trip
          </Button>
        </div>
      </form>
    </Card>
  );
}
