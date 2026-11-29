/**
 * Tiny per-key cache for anonymous aggregate queries (trends, insights):
 * concurrent and repeat requests within `ttlMs` share one database query.
 * Failed results are dropped so the next request retries. Not state that
 * matters: losing it only costs a query, so app replicas stay stateless.
 */
export function memoByKey<K, V>(fn: (key: K) => Promise<V>, ttlMs: number): (key: K) => Promise<V> {
  if (ttlMs <= 0) return fn;
  const cache = new Map<K, { at: number; value: Promise<V> }>();
  return (key) => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value;
    const value = fn(key);
    cache.set(key, { at: Date.now(), value });
    value.catch(() => cache.delete(key));
    return value;
  };
}
