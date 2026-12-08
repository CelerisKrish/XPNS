import { useState, type SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SyntheticEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.post<{ user: User }>("/auth/login", { email, password });
      window.location.assign(user.role === "admin" ? "/admin" : "/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach XPNS. Check your connection.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">XPNS</h1>
        <p className="mt-1 text-sm text-muted">Sign in with the email and password Celeris gave you.</p>

        <form onSubmit={onSubmit} className="mt-8 space-y-4 rounded-lg border border-line bg-surface p-6">
          <Field label="Work email">
            <Input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => { setEmail(e.target.value); }}
              autoFocus
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => { setPassword(e.target.value); }}
            />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button type="submit" busy={busy} className="w-full">
            Sign in
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-muted">Forgot your password? Ask the founder to reset it.</p>
      </div>
    </main>
  );
}
