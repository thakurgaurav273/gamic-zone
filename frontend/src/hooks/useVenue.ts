import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { playerVenue } from "@/lib/venue";
import type { VenueProfile } from "@/lib/venueProfile";

export interface VenueInfo extends VenueProfile {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  address: string | null;
  branchId: string | null;
}

export interface VenueListItem {
  name: string;
  slug: string;
  address: string | null;
  /** API path of the venue's first photo */
  coverUrl?: string | null;
}

const cache = new Map<string, VenueInfo>();
const pending = new Map<string, Promise<VenueInfo | null>>();
const keyOf = () => playerVenue() ?? "__default";

function loadVenue(): Promise<VenueInfo | null> {
  const key = keyOf();
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  if (!pending.has(key)) {
    const venue = playerVenue();
    const staffToken = localStorage.getItem("authToken");
    pending.set(
      key,
      fetch(`${API_BASE_URL}/venue`, { headers: venue ? { "X-Venue": venue } : {} })
        .then((r) => (r.ok ? (r.json() as Promise<VenueInfo>) : null))
        .then((v) => {
          if (v) {
            cache.set(key, v);
            if (!staffToken || !location.pathname.startsWith("/admin")) {
              document.title = `${v.name} | Book on Joyrack`;
            }
          }
          return v;
        })
        .catch(() => null)
        .finally(() => pending.delete(key))
    );
  }
  return pending.get(key)!;
}

/** Already-loaded venue, without waiting (e.g. to label a booking saved on this phone). */
export const cachedVenue = () => cache.get(keyOf()) ?? null;

/** The venue the player app is showing. */
export function useVenue() {
  const [venue, setVenue] = useState<VenueInfo | null>(cachedVenue());
  useEffect(() => {
    let alive = true;
    loadVenue().then((v) => alive && v && setVenue(v));
    return () => {
      alive = false;
    };
  }, []);
  return venue;
}

/** Venues players can pick from. */
export async function listVenues(q = ""): Promise<VenueListItem[]> {
  const r = await fetch(`${API_BASE_URL}/venues${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  if (!r.ok) throw new Error("Couldn't load venues. Check your connection and try again.");
  return (await r.json()).venues as VenueListItem[];
}

/** Short name for running copy: "the venue" until it has loaded. */
export const venueName = (v: VenueInfo | null, fallback = "the venue") => v?.name ?? fallback;
