"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";

import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { useApi } from "@/lib/use-api";

interface AuthState {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isLoading } = useApi<User>("/auth/me", { shouldRetryOnError: false });

  const signOut = useCallback(async () => {
    await api.post("/auth/logout").catch(() => undefined);
    window.location.replace("/login");
  }, []);

  return <AuthContext.Provider value={{ user: data ?? null, loading: isLoading, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

/** For pages that only render once the user is known. */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error("useUser called before sign-in");
  return user;
}
