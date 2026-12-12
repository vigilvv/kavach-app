import { useEffect, useState } from "react";
import { fetchStatus, type Status } from "./api";

// One request per page load, shared by every component that needs it.
let pending: Promise<Status> | null = null;
const listeners = new Set<() => void>();

/** Ask again (after login/logout: the live demo's full-access login changes what /status reports). */
export function refreshStatus() {
  pending = null;
  listeners.forEach((l) => l());
}

export function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    pending ??= fetchStatus().catch((e: unknown) => {
      pending = null;
      throw e;
    });
    pending
      .then((s) => alive && setStatus(s))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [version]);

  return { status, error };
}
