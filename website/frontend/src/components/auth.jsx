import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { announceAccount, onAccountChange } from "@/lib/account-channel";
import { disablePush } from "@/lib/push";
import { useApi } from "@/lib/use-api";
const AuthContext = createContext(null);
const homeFor = (user) => (user?.role === "admin" ? "/admin" : "/");
export function AuthProvider({ children }) {
    const { data, isLoading, mutate } = useApi("/auth/me", { shouldRetryOnError: false });
    // The person this tab was opened for. If the shared sign-in changes under it (another tab
    // signed in as someone else), the tab stops and says so instead of mixing two people's data.
    const owner = useRef(null);
    const [switched, setSwitched] = useState(null);
    useEffect(() => {
        if (!data?.id)
            return;
        if (owner.current === null)
            owner.current = data.id;
        else if (data.id !== owner.current)
            setSwitched(data);
    }, [data]);
    useEffect(() => onAccountChange((userId) => {
        if (userId === null) {
            window.location.replace("/login");
            return;
        }
        if (owner.current !== null && userId !== owner.current)
            void mutate();
    }), [mutate]);
    const signOut = useCallback(async () => {
        // This device stops alerting the person who signs out (a shared phone or laptop).
        await disablePush().catch(() => undefined);
        await api.post("/auth/logout").catch(() => undefined);
        announceAccount(null);
        window.location.replace("/login");
    }, []);
    // While switched, nothing of the old screen stays usable: it would act as the new person.
    const user = switched ? null : (data ?? null);
    return <AuthContext.Provider value={{ user, loading: isLoading || Boolean(switched), signOut }}>
      {switched ? <AccountSwitched to={switched}/> : children}
    </AuthContext.Provider>;
}
/** Shown in a tab whose sign-in was replaced by another tab. */
function AccountSwitched({ to }) {
    return (<main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">You signed in as {to.full_name} in another tab</h1>
        <p className="mt-2 text-sm text-muted">
          One browser can only be signed in as one person at a time, so this tab now belongs to {to.full_name} too.
          To use two accounts side by side, open the second one in another browser or a private window.
        </p>
        <button type="button" onClick={() => { window.location.assign(homeFor(to)); }} className="btn-primary mt-5 inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold">
          Continue as {to.full_name}
        </button>
      </div>
    </main>);
}
export function useAuth() {
    const value = useContext(AuthContext);
    if (!value)
        throw new Error("useAuth must be used inside AuthProvider");
    return value;
}
/** For pages that only render once the user is known. */
export function useUser() {
    const { user } = useAuth();
    if (!user)
        throw new Error("useUser called before sign-in");
    return user;
}
