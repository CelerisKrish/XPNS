import { createContext, useCallback, useContext } from "react";
import { api } from "@/lib/api";
import { disablePush } from "@/lib/push";
import { useApi } from "@/lib/use-api";
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
    const { data, isLoading } = useApi("/auth/me", { shouldRetryOnError: false });
    const signOut = useCallback(async () => {
        // This device stops alerting the person who signs out (a shared phone or laptop).
        await disablePush().catch(() => undefined);
        await api.post("/auth/logout").catch(() => undefined);
        window.location.replace("/login");
    }, []);
    return <AuthContext.Provider value={{ user: data ?? null, loading: isLoading, signOut }}>{children}</AuthContext.Provider>;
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
