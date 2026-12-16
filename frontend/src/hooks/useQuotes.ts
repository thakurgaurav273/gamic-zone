import { useEffect, useRef, useState } from "react";
import { activitiesAPI, type PriceQuote } from "@/lib/api";

/**
 * Prices from the API for every duration on screen, refreshed when players, station or durations change.
 * Keeps showing the previous prices while new ones load, so nothing flickers to empty.
 */
export function useQuotes(activityId: string | null, minutes: number[], players: number, unitId: string | null) {
  const [state, setState] = useState<{ players: number; unitId: string | null; map: Map<number, PriceQuote> }>({
    players: 1, unitId: null, map: new Map(),
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `${activityId}|${[...new Set(minutes)].sort((a, b) => a - b).join(",")}|${players}|${unitId ?? ""}`;
  const latest = useRef(key);

  useEffect(() => {
    if (!activityId || minutes.length === 0) return;
    latest.current = key;
    setLoading(true);
    const t = setTimeout(() => {
      activitiesAPI
        .quote(activityId, { minutes: [...new Set(minutes)], players, unitId })
        .then((r) => {
          if (latest.current !== key) return;
          setState({ players, unitId: unitId ?? null, map: new Map(r.quotes.map((q) => [q.minutes, q])) });
          setError(null);
        })
        .catch((e) => latest.current === key && setError(e?.message || "Couldn't get the price."))
        .finally(() => latest.current === key && setLoading(false));
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Prices for another player count or station are never shown as current; other durations stay while loading.
  const fresh = (m: number) =>
    state.players === players && state.unitId === (unitId ?? null) ? state.map.get(m) : undefined;
  return { quote: fresh, loading, error };
}
