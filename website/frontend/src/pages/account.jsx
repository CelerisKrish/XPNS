import { useState } from "react";
import { Link } from "react-router";
import { useUser } from "@/components/auth";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PasswordInput, PasswordStrength } from "@/components/ui/password";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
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
    return (<div className="max-w-3xl">
      <PageHeader title="Account" description="Your details and your password."/>

      <Card className="mb-6 overflow-hidden">
        <div className="brand-panel flex items-center gap-4 px-5 py-6 text-white">
          <Avatar name={user.full_name} size={52} onDark/>
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold tracking-[-0.01em]">{user.full_name}</p>
            <p className="truncate text-sm text-white/60">
              {user.email}
            </p>
          </div>
        </div>
        <dl className="grid text-sm sm:grid-cols-2">
          <div className="border-b border-line px-5 py-3.5 sm:border-b-0 sm:border-r">
            <dt className="text-xs text-muted">Designation</dt>
            <dd className="mt-0.5 font-medium">{user.designation || "—"}</dd>
          </div>
          <div className="px-5 py-3.5">
            <dt className="text-xs text-muted">Role</dt>
            <dd className="mt-0.5 font-medium">{user.role === "admin" ? "Founder (approves bills)" : "Employee"}</dd>
          </div>
        </dl>
        <p className="border-t border-line bg-sunken/40 px-5 py-3 text-xs text-muted">
          {user.role === "admin" ? "Change details from People." : "To change these, ask the founder."}
        </p>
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
      <nav aria-label="Policies" className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[13.5px] font-medium">
        <Link to="/guide" className="text-brand-blue underline-offset-4 hover:underline">How XPNS works</Link>
        <Link to="/terms" className="text-brand-blue underline-offset-4 hover:underline">Terms of use</Link>
        <Link to="/privacy" className="text-brand-blue underline-offset-4 hover:underline">Privacy</Link>
      </nav>
    </div>);
}
