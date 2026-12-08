import { useState, type SyntheticEvent } from "react";

import { AdminOnly } from "@/components/admin-only";
import { useUser } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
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

function People() {
  const me = useUser();
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const { data, mutate } = useApi<User[]>("/users");
  const people = data ?? null;
  const load = async () => {
    await mutate();
  };

  async function toggleActive(person: User) {
    const verb = person.is_active ? "Deactivate" : "Reactivate";
    if (!window.confirm(`${verb} ${person.full_name}? ${person.is_active ? "They will be signed out immediately." : ""}`)) return;
    try {
      await api.patch(`/users/${person.id}`, { is_active: !person.is_active });
      setMessage({ tone: "success", text: `${person.full_name} ${person.is_active ? "deactivated" : "reactivated"}.` });
      await load();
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
        title="People"
        description="Only people listed here can sign in. Give each person their own password."
        actions={
          <Button type="button" onClick={() => { setAdding((a) => !a); }}>
            {adding ? "Close" : "Add a person"}
          </Button>
        }
      />
      {adding ? (
        <AddPerson
          onAdded={async (name) => {
            setAdding(false);
            setMessage({ tone: "success", text: `${name} can now sign in. Share their password privately.` });
            await load();
          }}
        />
      ) : null}
      {message ? (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      ) : null}
      <Card>
        {people === null ? (
          <Empty title="Loading…" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Designation</th>
                  <th className="px-4 py-2.5 font-medium">Reporting manager</th>
                  <th className="px-4 py-2.5 font-medium">Access</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} className={`border-b border-line last:border-0 ${p.is_active ? "" : "text-muted"}`}>
                    <td className="px-4 py-3">
                      <span className="font-medium">{p.full_name}</span>
                      <span className="block text-xs text-muted">{p.email}</span>
                    </td>
                    <td className="px-4 py-3">{p.designation}</td>
                    <td className="px-4 py-3">{p.reporting_manager}</td>
                    <td className="px-4 py-3">{!p.is_active ? "Deactivated" : p.role === "admin" ? "Founder (sees everyone)" : "Employee"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Button type="button" variant="ghost" onClick={() => void resetPassword(p)}>
                        Reset password
                      </Button>
                      {p.id !== me.id ? (
                        <Button type="button" variant={p.is_active ? "danger" : "secondary"} onClick={() => void toggleActive(p)}>
                          {p.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function AddPerson({ onAdded }: { onAdded: (name: string) => Promise<void> }) {
  const [form, setForm] = useState({
    email: "",
    full_name: "",
    designation: "",
    reporting_manager: "",
    role: "employee" as Role,
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); };

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api.post("/users", form);
      await onAdded(form.full_name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add this person.");
    }
  }

  return (
    <Card className="mb-6 p-5">
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <Input required maxLength={120} value={form.full_name} onChange={(e) => { set({ full_name: e.target.value }); }} autoFocus />
        </Field>
        <Field label="Company email">
          <Input type="email" required value={form.email} onChange={(e) => { set({ email: e.target.value }); }} />
        </Field>
        <Field label="Designation" hint="Printed on their reimbursement form.">
          <Input maxLength={120} value={form.designation} onChange={(e) => { set({ designation: e.target.value }); }} />
        </Field>
        <Field label="Reporting manager" hint="Printed on their reimbursement form.">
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
        <div className="sm:col-span-2">
          <Button type="submit">Add person</Button>
        </div>
      </form>
    </Card>
  );
}
