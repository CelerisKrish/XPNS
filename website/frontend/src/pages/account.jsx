import { useState } from "react";
import { Link } from "react-router";
import { useUser } from "@/components/auth";
import { ThemeSwitch } from "@/components/theme-switch";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { PasswordInput, PasswordStrength } from "@/components/ui/password";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, query } from "@/lib/api";
import { currentMonth, monthLabel } from "@/lib/format";
import { useApi } from "@/lib/use-api";
export default function AccountPage() {
    const user = useUser();
    const toast = useToast();
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [repeat, setRepeat] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function submit(event) {
        event.preventDefault();
        if (next !== repeat) {
            setError("The new passwords do not match.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await api.post("/auth/password", { current_password: current, new_password: next });
            setCurrent("");
            setNext("");
            setRepeat("");
            toast("Password changed. Other devices have been signed out.");
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not change the password.");
        }
        finally {
            setBusy(false);
        }
    }
    const list = useApi(`/expenses${query({ user_id: user.id })}`);
    const budgets = useApi(`/budgets${query({ month: currentMonth() })}`);
    const mine = list.data ?? null;
    const budget = budgets.data?.find((b) => b.user_id === user.id) ?? null;
    const sum = (statuses) => (mine ?? []).filter((e) => statuses.includes(e.status)).reduce((t, e) => t + Number(e.amount_inr), 0);
    const facts = [
        { label: "Role", value: user.role === "admin" ? "Founder" : "Employee" },
        { label: "Member since", value: user.created_at ? new Date(user.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "–" },
        { label: `Budget, ${monthLabel(currentMonth()).split(" ")[0]}`, value: budgets.data ? (budget ? <Money value={budget.budget_inr}/> : "Not set") : null },
        { label: "Paid back to you", value: mine ? <Money value={sum(["paid"])}/> : null },
    ];
    const counts = mine ? {
        total: mine.length,
        waiting: mine.filter((e) => e.status === "submitted").length,
        drafts: mine.filter((e) => e.status === "draft" || e.status === "sent_back").length,
    } : null;
    return (<div className="max-w-3xl">
      <PageHeader title="Account" description="Your details and your password."/>

      <Card className="mb-6 overflow-hidden">
        <div className="brand-panel flex items-center gap-4 px-5 py-6 text-white">
          <Avatar name={user.full_name} size={60} onDark/>
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold tracking-[-0.01em]">{user.full_name}</p>
            <p className="truncate text-sm text-white/60">
              {user.email}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 text-sm sm:grid-cols-4">
          {facts.map((f, i) => (<div key={f.label} className={`min-w-0 border-line px-5 py-4 ${i % 2 ? "" : "border-r"} ${i < 2 ? "border-b sm:border-b-0" : ""} sm:border-r sm:last:border-r-0`}>
              <dt className="text-[12px] text-muted">{f.label}</dt>
              <dd className="mt-1 truncate text-[15px] font-semibold">{f.value ?? <Skeleton className="h-4 w-20"/>}</dd>
            </div>))}
        </dl>
        <p className="border-t border-line bg-sunken/40 px-5 py-3 text-[13px] text-muted">
          {counts ? `${String(counts.total)} ${counts.total === 1 ? "bill" : "bills"} in XPNS · ${String(counts.waiting)} waiting for approval · ${String(counts.drafts)} not sent yet` : "Loading your bills…"}
        </p>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Appearance" description="Light, dark, or follow your phone. Saved on this device."/>
        <div className="p-5">
          <ThemeSwitch className="max-w-sm"/>
        </div>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Change password" description="Changing it signs you out on every other device."/>
        <form onSubmit={(e) => void submit(e)} className="p-5">
          <div className="max-w-sm space-y-5">
          <Field label="Current password">
            <PasswordInput autoComplete="current-password" required value={current} onChange={(e) => { setCurrent(e.target.value); }}/>
          </Field>
          <Field label="New password">
            <PasswordInput autoComplete="new-password" minLength={10} required value={next} onChange={(e) => { setNext(e.target.value); }}/>
            <PasswordStrength value={next}/>
          </Field>
          <Field label="Repeat new password" error={repeat && next !== repeat ? "Does not match yet." : null}>
            <PasswordInput autoComplete="new-password" minLength={10} required value={repeat} onChange={(e) => { setRepeat(e.target.value); }}/>
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
          <div className="-mx-5 -mb-5 mt-6 flex justify-end border-t border-line bg-sunken/40 px-5 py-3.5">
            <Button type="submit" busy={busy}>
              Change password
            </Button>
          </div>
        </form>
      </Card>
      <nav aria-label="Policies" className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[14px] font-medium">
        <Link to="/guide" className="text-brand-blue underline-offset-4 hover:underline">How XPNS works</Link>
        <Link to="/terms" className="text-brand-blue underline-offset-4 hover:underline">Terms of use</Link>
        <Link to="/privacy" className="text-brand-blue underline-offset-4 hover:underline">Privacy</Link>
      </nav>
    </div>);
}
