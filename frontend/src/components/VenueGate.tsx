import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ChevronDown, MapPin } from "lucide-react";
import { listVenues, useVenue } from "@/hooks/useVenue";
import { playerVenue, setPlayerVenue } from "@/lib/venue";
import { cn } from "@/lib/utils";

/**
 * Booking screens need a venue. A QR code or link sets one; otherwise the player picks it. With only one venue
 * on the platform it is picked for them.
 */
export function VenueGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [state, setState] = useState<"ok" | "checking" | "pick">(playerVenue() ? "ok" : "checking");

  useEffect(() => {
    if (state !== "checking") return;
    listVenues()
      .then((list) => {
        if (list.length === 1) {
          setPlayerVenue(list[0].slug);
          setState("ok");
        } else setState(list.length === 0 ? "ok" : "pick");
      })
      .catch(() => setState("ok")); // offline: fall back to the default venue rather than blocking
  }, [state]);

  if (state === "pick") {
    return <Navigate to={`/venues?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (state === "checking") return <div className="min-h-screen bg-background" aria-busy="true" />;
  return <>{children}</>;
}

/** "📍 Venue name ▾": where this booking goes, and the way to change it. */
export function VenueChip({ className, prefix }: { className?: string; prefix?: string }) {
  const venue = useVenue();
  const { pathname, search } = useLocation();
  return (
    <Link
      to={`/venues?next=${encodeURIComponent(pathname + search)}`}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-border bg-card/60 px-2.5 py-1.5 text-sm text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      aria-label={venue ? `${prefix ?? "Venue"}: ${venue.name}. Change venue` : "Choose a venue"}
    >
      <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
      {prefix && <span className="shrink-0 text-muted-foreground">{prefix}</span>}
      <span className="truncate font-medium">{venue?.name ?? "Choose venue"}</span>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
