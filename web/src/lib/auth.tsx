import { refreshStatus } from "./useStatus";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

export interface User {
  id: number;
  username: string;
  isDemo: boolean;
}

export type AuthError = "wrong_credentials" | "username_taken" | "invalid" | "rate_limited" | "network";

interface AuthState {
  user: User | null;
  /** True until the first /api/auth/me answer. */
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthError | null>;
  register: (username: string, password: string) => Promise<AuthError | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function post(path: string, body?: unknown): Promise<{ status: number; data: { user?: User; error?: string } }> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

/** Session lives in an httpOnly cookie; the page only learns who is logged in from /api/auth/me. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d: { user: User | null }) => setUser(d.user))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const submit = useCallback(async (path: string, username: string, password: string): Promise<AuthError | null> => {
    try {
      const { status, data } = await post(path, { username, password });
      if (data.user) {
        setUser(data.user);
        refreshStatus();
        return null;
      }
      if (status === 429) return "rate_limited";
      if (data.error === "wrong_credentials" || data.error === "username_taken") return data.error;
      return "invalid";
    } catch {
      return "network";
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      login: (u, p) => submit("/api/auth/login", u, p),
      register: (u, p) => submit("/api/auth/register", u, p),
      logout: async () => {
        await post("/api/auth/logout").catch(() => {});
        setUser(null);
        refreshStatus();
      },
    }),
    [user, loading, submit],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
