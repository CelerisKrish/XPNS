import { useState } from "react";
import { useAuth } from "@/components/auth";
import { Dialog } from "@/components/ui/dialog";
/** Asks before signing out: one stray tap in the menu should not cost a password. */
export function SignOutDialog({ onClose }) {
    const { user, signOut } = useAuth();
    const [busy, setBusy] = useState(false);
    return (<Dialog title="Sign out of XPNS?" description={<>You're signed in as <span className="font-medium text-foreground">{user?.email}</span>. Your bills stay saved; you'll need your password to sign in again.</>} confirm="Sign out" tone="danger" busy={busy} onClose={onClose} onConfirm={async () => {
            setBusy(true);
            try {
                await signOut();
            }
            finally {
                setBusy(false);
                onClose();
            }
        }}/>);
}
