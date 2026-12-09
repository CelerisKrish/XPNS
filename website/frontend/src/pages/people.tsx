import { useState, type SyntheticEvent } from "react";

import { AdminOnly } from "@/components/admin-only";
import { useUser } from "@/components/auth";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stat, StatRow } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { PlusIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Role, User } from "@/lib/types";

export default function PeoplePage() {
  return (
    <AdminOnly>
      <People />
    </AdminOnly>
  );
}

function PersonRow({
  person,
  isMe,
  onReset,
  onToggle,
}: {
  person: User;
  isMe: boolean;
  onReset: () => void;
  onToggle: () => void;
}) {
  const role = person.role === "admin" ? "Founder · sees everyone" : "Employee · own bills only";
  const work = [person.designation, person.reporting_manager ? `reports to ${person.reporting_manager}` : ""].filter(Boolean).join(", ");
  return (
    <li className={`flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center ${person.is_active ? "" : "bg-sunken/40"}`}>
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <Avatar name={person.full_name} size={38} muted={!person.is_active} />
        <div className="min-w-0">
          <p className={`truncate font-medium ${person.is_active ? "" : "text-muted"}`}>
            {person.full_name}
            {isMe ? <span className="ml-2 text-xs font-normal text-subtle">you</span> : null}
          </p>
          <p className="truncate text-sm text-muted">{person.email}</p>
        </div>
      </div>
      <div className="min-w-0 text-sm sm:w-64">
        <p className="truncate">{work || <span className="text-subtle">No designation</span>}</p>
        <p className={`truncate text-xs ${person.is_active ? "text-muted" : "text-danger"}`}>{person.is_active ? role : "Deactivated · cannot sign in"}</p>
      </div>
      <div className="flex shrink-0 gap-1 sm:justify-end">
        <Button type="button" variant="ghost" className="h-9" onClick={onReset}>
          Reset password
        </Button>
        {!isMe ? (
          <Button type="button" variant={person.is_active ? "danger" : "secondary"} className="h-9" onClick={onToggle}>
            {person.is_active ? "Deactivate" : "Reactivate"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function People() {
  const me = useUser();
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const { data, mutate } = useApi<User[]>("/users");
  const people = data ?? null;
  const active = people?.filter((p) => p.is_active).length ?? 0;
  const founders = people?.filter((p) => p.is_active && p.role === "admin").length ?? 0;
  const sorted = people ? [...people].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.full_name.localeCompare(b.full_name)) : null;

  async function toggleActive(person: User) {
    const verb = person.is_active ? "Deactivate" : "Reactivate";
    if (!window.confirm(`${verb} ${person.full_name}? ${person.is_active ? "They will be signed out immediately." : ""}`)) return;
    try {
      await api.patch(`/users/${person.id}`, { is_active: !person.is_active });
      setMessage({ tone: "success", text: `${person.full_name} ${person.is_active ? "deactivated" : "reactivated"}.` });
      await mutate();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "That did not work." });
    }
  }

  async function resetPassword(person: User) {
    const password = window.prompt(`New password for ${person.full_name} (at least 10 characters). Tell them in person or by phone.`);
    if (!password) return;
    try {
      await api.post(`/users/${person.id}/password`, { password });
      setMessage({ tone: "success", text: `Password reset for ${person.full_name}. They have been signed out everywhere.` });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "That did not work." });
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Founder"
        title="People"
        description="Only people listed here can sign in. Each person gets their own password."
        actions={
          adding ? null : (
            <Button type="button" onClick={() => { setAdding(true); }}>
              <PlusIcon /> Add a person
            </Button>
          )
        }
      />
      {adding ? (
        <AddPerson
          onCancel={() => { setAdding(false); }}
          onAdded={async (name) => {
            setAdding(false);
            setMessage({ tone: "success", text: `${name} can now sign in. Share their password privately.` });
            await mutate();
          }}
        />
      ) : null}
      {message ? (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      ) : null}

      <StatRow>
        <Stat primary label="Can sign in" value={people ? active : "–"} detail={active === 1 ? "person" : "people"} />
        <Stat label="Founders" value={people ? founders : "–"} detail="approve bills" />
        <Stat label="Deactivated" value={people ? people.length - active : "–"} detail="cannot sign in" />
      </StatRow>
      <Card className="overflow-hidden">
        <CardHeader title="Everyone" description="Sorted by name. Deactivated people stay listed so their bills keep a name." />
        {sorted === null ? (
          <ListSkeleton />
        ) : (
          <ul className="divide-y divide-line">
            {sorted.map((p) => (
              <PersonRow
                key={p.id}
                person={p}
                isMe={p.id === me.id}
                onReset={() => void resetPassword(p)}
                onToggle={() => void toggleActive(p)}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AddPerson({ onAdded, onCancel }: { onAdded: (name: string) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState({
    email: "",
    full_name: "",
    designation: "",
    reporting_manager: "",
    role: "employee" as Role,
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); };

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/users", form);
      await onAdded(form.full_name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add this person.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-8">
      <CardHeader title="Add a person" description="Designation and reporting manager are printed on their reimbursement form." />
      <form onSubmit={(e) => void submit(e)} className="grid gap-5 p-5 sm:grid-cols-2">
        <Field label="Full name">
          <Input required maxLength={120} value={form.full_name} onChange={(e) => { set({ full_name: e.target.value }); }} autoFocus />
        </Field>
        <Field label="Company email">
          <Input type="email" required value={form.email} onChange={(e) => { set({ email: e.target.value }); }} />
        </Field>
        <Field label="Designation">
          <Input maxLength={120} value={form.designation} onChange={(e) => { set({ designation: e.target.value }); }} />
        </Field>
        <Field label="Reporting manager">
          <Input maxLength={120} value={form.reporting_manager} onChange={(e) => { set({ reporting_manager: e.target.value }); }} />
        </Field>
        <Field label="Access">
          <Select value={form.role} onChange={(e) => { set({ role: e.target.value as Role }); }}>
            <option value="employee">Employee: sees only their own expenses</option>
            <option value="admin">Founder: sees and approves everyone&apos;s</option>
          </Select>
        </Field>
        <Field label="Password" hint="At least 10 characters. Share it privately.">
          <Input type="text" autoComplete="off" minLength={10} required value={form.password} onChange={(e) => { set({ password: e.target.value }); }} />
        </Field>
        {error ? (
          <div className="sm:col-span-2">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}
        <div className="-mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Add person
          </Button>
        </div>
      </form>
    </Card>
  );
}
