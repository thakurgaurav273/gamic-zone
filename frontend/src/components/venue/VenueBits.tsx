/**
 * Small pieces of the public venue page, shared with the home screen and the booking screen:
 * open-now line, contact buttons, and an activity's setup details and games.
 */
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Clock, MapPin, MessageCircle, Phone, Instagram, Cpu, Gamepad2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  directionsLink, instagramLink, openStatus, telLink, whatsappLink, type DayHours,
} from "@/lib/venueProfile";

/** Re-render every minute so "Open now / Closes soon" stays true while the page is open. */
export function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function OpenNow({ hours, timezone, className }: { hours: DayHours[] | null; timezone?: string; className?: string }) {
  const now = useMinuteClock();
  const status = openStatus(hours, timezone, now);
  if (!status) return null;
  return (
    <p className={cn("flex items-center gap-2 text-sm", className)}>
      <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className={cn("font-semibold", status.open ? (status.closingSoon ? "text-warning" : "text-free") : "text-busy")}>
        {status.label}
      </span>
      {status.detail && <span className="text-muted-foreground">{status.detail}</span>}
    </p>
  );
}

interface ContactVenue {
  name: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  mapUrl: string | null;
  instagram: string | null;
}

type Action = { href: string; label: string; icon: ComponentType<{ className?: string }>; external?: boolean };

export function contactActions(v: ContactVenue): Action[] {
  const actions: Action[] = [];
  if (v.phone) actions.push({ href: telLink(v.phone), label: "Call", icon: Phone });
  if (v.whatsapp) actions.push({ href: whatsappLink(v.whatsapp, v.name), label: "WhatsApp", icon: MessageCircle, external: true });
  const map = directionsLink(v.name, v.address, v.mapUrl);
  if (map) actions.push({ href: map, label: "Directions", icon: MapPin, external: true });
  if (v.instagram) actions.push({ href: instagramLink(v.instagram), label: "Instagram", icon: Instagram, external: true });
  return actions;
}

/** Row of round-cornered buttons: Call, WhatsApp, Directions, Instagram (only those the venue filled in). */
export function ContactButtons({
  venue, className, compact, iconOnly,
}: { venue: ContactVenue; className?: string; compact?: boolean; iconOnly?: boolean }) {
  const actions = contactActions(venue);
  if (actions.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {actions.map(({ href, label, icon: Icon, external }) => (
        <li key={label}>
          <a
            href={href}
            {...(external && { target: "_blank", rel: "noopener noreferrer" })}
            aria-label={`${label} ${venue.name}`}
            title={iconOnly ? label : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl border border-border bg-card font-medium text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              iconOnly ? "h-9 w-9 justify-center" : compact ? "px-3 py-2 text-sm" : "px-4 py-2.5 text-sm"
            )}
          >
            <Icon className={cn("h-4 w-4", label === "WhatsApp" ? "text-free" : "text-primary")} />
            {!iconOnly && label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Setup chips ("RTX 4060", "240Hz") and the game list, searchable once it's long. */
export function SetupAndGames({
  features, games, className, initialGames = 12,
}: { features: string[]; games: string[]; className?: string; initialGames?: number }) {
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? games.filter((g) => g.toLowerCase().includes(t)) : games;
  }, [games, q]);
  if (features.length === 0 && games.length === 0) return null;
  const searchable = games.length > initialGames;
  const shown = showAll || q ? filtered : filtered.slice(0, initialGames);

  return (
    <div className={cn("space-y-4", className)}>
      {features.length > 0 && (
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Cpu className="h-4 w-4 text-muted-foreground" aria-hidden />
            The setup
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {features.map((f) => (
              <li key={f} className="rounded-lg border border-border bg-raised px-2.5 py-1 text-sm text-foreground">{f}</li>
            ))}
          </ul>
        </div>
      )}
      {games.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Gamepad2 className="h-4 w-4 text-muted-foreground" aria-hidden />
              Games <span className="tabular font-normal text-muted-foreground">({games.length})</span>
            </h3>
          </div>
          {searchable && (
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Is my game here?"
                aria-label="Search games"
                className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}
          {shown.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {shown.map((g) => (
                <li key={g} className="rounded-lg bg-primary/10 px-2.5 py-1 text-sm text-foreground">{g}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Not on the list. Ask at the counter, they may still have it.</p>
          )}
          {!q && filtered.length > initialGames && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-2 text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              {showAll ? "Show fewer" : `Show all ${filtered.length}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
