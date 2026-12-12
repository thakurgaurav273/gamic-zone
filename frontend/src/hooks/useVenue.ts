import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { playerVenue } from "@/lib/venue";

export interface VenueInfo {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
}

let cached: VenueInfo | null = null;
let pending: Promise<VenueInfo | null> | null = null;

function loadVenue(): Promise<VenueInfo | null> {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    const venue = playerVenue();
    pending = fetch(`${API_BASE_URL}/venue`, { headers: venue ? { "X-Venue": venue } : {} })
      .then((r) => (r.ok ? (r.json() as Promise<VenueInfo>) : null))
      .then((v) => {
        cached = v;
        if (v) document.title = document.title.replace(/A3 House of Friends/g, v.name);
        return v;
      })
      .catch(() => null)
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** The venue the player app is showing (its name goes in copy like "book when you're nearly at …"). */
export function useVenue() {
  const [venue, setVenue] = useState<VenueInfo | null>(cached);
  useEffect(() => {
    let alive = true;
    loadVenue().then((v) => alive && v && setVenue(v));
    return () => {
      alive = false;
    };
  }, []);
  return venue;
}

/** Short name for running copy: "the venue" until it has loaded. */
export const venueName = (v: VenueInfo | null, fallback = "the venue") => v?.name ?? fallback;
