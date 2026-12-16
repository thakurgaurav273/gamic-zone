import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, MapPin, Search, RefreshCw } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listVenues, type VenueListItem } from "@/hooks/useVenue";
import { playerVenue, setPlayerVenue } from "@/lib/venue";
import { cn } from "@/lib/utils";
import { photoSrc } from "@/lib/venueProfile";
import { TAB_BAR_SPACE } from "@/components/CustomerNav";

/** "Where are you playing?" — for players who didn't arrive through a venue's QR code or link. */
export default function Venues() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";
  const current = playerVenue();
  const [venues, setVenues] = useState<VenueListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = () => {
    setError(null);
    setVenues(null);
    listVenues()
      .then(setVenues)
      .catch((e) => setError(e.message));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    if (!venues) return [];
    const t = q.trim().toLowerCase();
    return t ? venues.filter((v) => v.name.toLowerCase().includes(t) || v.address?.toLowerCase().includes(t)) : venues;
  }, [venues, q]);

  const pick = (slug: string) => {
    setPlayerVenue(slug);
    // Full load so every screen (and the live connection) starts fresh for the new venue.
    window.location.assign(next.startsWith("/") ? next : "/");
  };

  return (
    <div className="min-h-screen gradient-mesh">
      <div className={cn("container mx-auto max-w-lg px-5 pt-5 md:pt-10 lg:pt-14", TAB_BAR_SPACE)}>
        <div className="flex items-center justify-between lg:hidden">
          <Logo size="sm" />
          <ThemeToggle inline className="text-muted-foreground" />
        </div>

        <h1 className="mt-8 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground md:text-4xl">
          Where are you playing?
        </h1>
        <p className="mt-2 text-muted-foreground">
          Pick the café to see what's free and book. At the café? Scanning its QR code takes you straight there.
        </p>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or area"
            aria-label="Search venues"
            className="h-12 bg-card pl-10 text-base"
          />
        </div>

        <div className="mt-4">
          {error ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="font-medium text-foreground">Couldn't load venues</p>
              <p className="mt-1 text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={load}>
                <RefreshCw />
                Try again
              </Button>
            </div>
          ) : !venues ? (
            <ul className="space-y-2" aria-busy="true" aria-label="Loading venues">
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={i} className="rounded-xl border border-border bg-card p-4">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="mt-2 h-3 w-56" />
                </li>
              ))}
            </ul>
          ) : shown.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <p className="font-medium text-foreground">{q ? `No venue matches "${q.trim()}"` : "No venues are taking bookings yet"}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {q ? "Check the spelling, or search by area." : "Check back soon, or scan the QR code at the café."}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {shown.map((v) => (
                <li key={v.slug}>
                  <button
                    type="button"
                    onClick={() => pick(v.slug)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      v.slug === current ? "border-primary/50" : "border-border"
                    )}
                  >
                    {v.coverUrl ? (
                      <img
                        src={photoSrc(v.coverUrl)}
                        alt=""
                        loading="lazy"
                        className="h-12 w-16 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="grid h-12 w-16 shrink-0 place-items-center rounded-lg bg-raised text-primary">
                        <MapPin className="h-4 w-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{v.name}</span>
                      {v.address && <span className="mt-0.5 block text-sm text-muted-foreground [overflow-wrap:anywhere]">{v.address}</span>}
                    </span>
                    {v.slug === current ? (
                      <span className="shrink-0 text-xs font-medium text-primary">Selected</span>
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {current && (
          <Button variant="ghost" className="mt-4 w-full text-muted-foreground" onClick={() => navigate(-1)}>
            Keep my current venue
          </Button>
        )}
      </div>
    </div>
  );
}
