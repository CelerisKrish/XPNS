import { useState, type SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api } from "@/lib/api";

export default function AccountPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (next !== repeat) {
      setMessage({ tone: "error", text: "The new passwords do not match." });
      return;
    }
    try {
      await api.post("/auth/password", { current_password: current, new_password: next });
      setCurrent("");
      setNext("");
      setRepeat("");
      setMessage({ tone: "success", text: "Password changed. Other devices have been signed out." });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Could not change the password." });
    }
  }

  return (
    <div className="max-w-md">
      <PageHeader title="Change password" />
      <Card className="p-5">
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <Field label="Current password">
            <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => { setCurrent(e.target.value); }} />
          </Field>
          <Field label="New password" hint="At least 10 characters.">
            <Input type="password" autoComplete="new-password" minLength={10} required value={next} onChange={(e) => { setNext(e.target.value); }} />
          </Field>
          <Field label="Repeat new password">
            <Input type="password" autoComplete="new-password" minLength={10} required value={repeat} onChange={(e) => { setRepeat(e.target.value); }} />
          </Field>
          {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
          <Button type="submit">Change password</Button>
        </form>
      </Card>
    </div>
  );
}
