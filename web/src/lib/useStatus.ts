import { useEffect, useState } from "react";
import { fetchStatus, type Status } from "./api";

// One request per page load, shared by every component that needs it.
let pending: Promise<Status> | null = null;

export function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }, []);

  return { status, error };
}
