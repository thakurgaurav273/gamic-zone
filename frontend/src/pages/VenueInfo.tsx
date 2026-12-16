import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, ChevronRight, MapPin } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountButton, TAB_BAR_SPACE } from "@/components/CustomerNav";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivityArt, artKindFor } from "@/components/ActivityArt";
import { ContactButtons, OpenNow, SetupAndGames } from "@/components/venue/VenueBits";
import { useVenue, type VenueInfo as Venue } from "@/hooks/useVenue";
import { activitiesAPI } from "@/lib/api";
import { calculateActivityPrice, isPeakHour } from "@/lib/constants";
import { formatCurrency, formatDuration, type Activity } from "@/lib/types";
import { DAYS, directionsLink, formatDayHours, formatDays, formatMinutes, formatTime, photoSrc, venueClock } from "@/lib/venueProfile";
import { cn } from "@/lib/utils";

/** What this page reads from /activities. */
type PlayActivity = Omit<Activity, "id" | "description" | "units"> & {
  id: string;
  type: string;
  description?: string | null;
  units?: { id: string; status: string }[];
  features?: string[];
  games?: string[];
  fromPrice?: number;
  playerRates?: { players: number; rate: number }[];
  durationDiscounts?: { minMinutes: number; percent: number }[];
  offerNow?: { label: string; percent: number } | null;
};

const rateUnit = (a: PlayActivity) => (a.pricingType === "per-hour" ? "/hr" : a.pricingType === "per-minute" ? "/min" : "/session");

const section = "font-display text-lg font-bold tracking-[-0.02em] text-foreground";

/** Google reads this to show hours, phone and address for "<venue> near me" searches. */
function StructuredData({ venue }: { venue: Venue }) {
  useEffect(() => {
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const data: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "EntertainmentBusiness",
      name: venue.name,
      url: `${window.location.origin}/venue?v=${venue.slug}`,
      ...(venue.about && { description: venue.about }),
      ...(venue.address && { address: venue.address }),
      ...(venue.phone && { telephone: venue.phone }),
      ...(venue.photos.length > 0 && { image: venue.photos.map((p) => photoSrc(p.url)) }),
      ...(venue.hours && {
        openingHoursSpecification: venue.hours
          .map((d, i) => (d.closed ? null : { "@type": "OpeningHoursSpecification", dayOfWeek: days[i], opens: d.open, closes: d.close }))
          .filter(Boolean),
      }),
      ...(venue.instagram && { sameAs: [`https://instagram.com/${venue.instagram}`] }),
    };
    const el = document.createElement("script");
    el.type = "application/ld+json";
    el.text = JSON.stringify(data);
    document.head.appendChild(el);
    const desc = document.querySelector('meta[name="description"]');
    const before = desc?.getAttribute("content") ?? null;
    if (desc && venue.about) desc.setAttribute("content", venue.about.slice(0, 160));
    return () => {
      el.remove();
      if (desc && before !== null) desc.setAttribute("content", before);
    };
  }, [venue]);
  return null;
}

function Gallery({ venue, fallbackKind }: { venue: Venue; fallbackKind: ReturnType<typeof artKindFor> | null }) {
  const [index, setIndex] = useState(0);
  const photos = venue.photos;
  if (photos.length === 0) {
    return (
      <div className="relative aspect-[16/9] overflow-hidden md:rounded-3xl lg:aspect-[21/9]">
        {fallbackKind ? <ActivityArt kind={fallbackKind} /> : <div className="h-full w-full gradient-mesh bg-raised" />}
      </div>
    );
  }
  return (
    <div className="relative">
      <ul
        className="flex aspect-[16/9] snap-x snap-mandatory overflow-x-auto scroll-smooth md:rounded-3xl lg:aspect-[21/9] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        aria-label={`Photos of ${venue.name}`}
      >
        {photos.map((p, i) => (
          <li key={p.id} className="relative h-full w-full shrink-0 snap-center">
            <img
              src={photoSrc(p.url)}
              alt={p.caption || `${venue.name}, photo ${i + 1}`}
              width={p.width}
              height={p.height}
              loading={i === 0 ? "eager" : "lazy"}
              className="h-full w-full object-cover"
            />
            {p.caption && (
              <span className="absolute bottom-3 left-3 max-w-[80%] rounded-lg bg-black/50 px-2.5 py-1 text-xs text-white backdrop-blur-md">
                {p.caption}
              </span>
            )}
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <div className="pointer-events-none absolute bottom-3 right-3 flex gap-1.5 rounded-full bg-black/40 px-2 py-1.5 backdrop-blur-md" aria-hidden>
          {photos.map((p, i) => (
            <span key={p.id} className={cn("h-1.5 w-1.5 rounded-full", i === index ? "bg-white" : "bg-white/40")} />
          ))}
        </div>
      )}
    </div>
  );
}

/** "About this venue": everything a player checks before coming over. */
export default function VenueInfo() {
  const venue = useVenue();
  const navigate = useNavigate();
  const [activities, setActivities] = useState<PlayActivity[] | null>(null);

  useEffect(() => {
    activitiesAPI.getAll(true).then((a) => setActivities(Array.isArray(a) ? (a as PlayActivity[]) : [])).catch(() => setActivities([]));
  }, []);

  useEffect(() => {
    if (venue) document.title = `${venue.name} | Hours, games and booking`;
  }, [venue]);

  const today = useMemo(() => venueClock(venue?.timezone).day, [venue?.timezone]);
  const peak = isPeakHour();

  if (!venue) {
    return (
      <div className="min-h-screen gradient-mesh" aria-busy="true">
        <Skeleton className="aspect-[16/9] w-full rounded-none" />
        <div className="mx-auto max-w-lg space-y-3 px-5 pt-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    );
  }

  const firstActivity = activities?.[0];
  const map = directionsLink(venue.name, venue.address, venue.mapUrl);

  return (
    <div className="min-h-screen gradient-mesh">
      <StructuredData venue={venue} />
      <div className={cn("mx-auto max-w-lg md:max-w-3xl md:px-6 md:pt-6 lg:max-w-5xl lg:px-8", TAB_BAR_SPACE)}>
        <div className="relative">
          <Gallery venue={venue} fallbackKind={firstActivity ? artKindFor(firstActivity.type, firstActivity.name) : null} />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Back"
            className="absolute left-3 top-3 rounded-lg bg-black/40 text-white backdrop-blur-md hover:bg-black/60 hover:text-white"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="absolute right-3 top-3 flex items-center gap-1 rounded-lg bg-black/40 text-white backdrop-blur-md lg:hidden">
            <ThemeToggle inline className="text-white" />
            <AccountButton />
          </div>
        </div>

        <div className="px-5 pt-6 md:px-0 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
          <div className="min-w-0 space-y-9">
            {/* Name, where, open now, contact */}
            <header>
              <h1 className="font-display text-[1.9rem] font-bold leading-[1.1] tracking-[-0.035em] text-foreground md:text-4xl [overflow-wrap:anywhere]">
                {venue.name}
              </h1>
              {venue.address && (
                <p className="mt-2 flex items-start gap-2 text-[15px] text-muted-foreground">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {map ? (
                    <a href={map} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline [overflow-wrap:anywhere]">
                      {venue.address}
                    </a>
                  ) : (
                    <span className="[overflow-wrap:anywhere]">{venue.address}</span>
                  )}
                </p>
              )}
              <OpenNow hours={venue.hours} timezone={venue.timezone} className="mt-2" />
              <ContactButtons venue={venue} className="mt-4" />
            </header>

            {venue.about && (
              <section aria-labelledby="about-h">
                <h2 id="about-h" className="sr-only">About</h2>
                <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">{venue.about}</p>
              </section>
            )}

            {/* What you can play */}
            <section aria-labelledby="play-h">
              <h2 id="play-h" className={section}>What you can play</h2>
              {activities === null ? (
                <div className="mt-3 space-y-3">
                  <Skeleton className="h-28 w-full rounded-2xl" />
                  <Skeleton className="h-28 w-full rounded-2xl" />
                </div>
              ) : activities.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Nothing is open for booking right now. Ask at the counter.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {activities.map((a) => {
                    const units = a.units ?? [];
                    const free = units.filter((u) => u.status === "available").length;
                    const price = a.fromPrice ?? calculateActivityPrice(a as unknown as Activity, a.minimumDuration, peak);
                    return (
                      <li key={a.id} className="rounded-2xl border border-border bg-card p-4 shadow-soft">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-foreground">{a.name}</h3>
                            {a.description && <p className="mt-0.5 text-sm text-muted-foreground">{a.description}</p>}
                            <p className="tabular mt-1.5 text-sm text-muted-foreground">
                              {units.length} {units.length === 1 ? "station" : "stations"} ·{" "}
                              <span className="font-semibold text-foreground">{formatCurrency(price)}</span> for {formatDuration(a.minimumDuration)}
                            </p>
                          </div>
                          <Button size="sm" className="shrink-0 rounded-xl" onClick={() => navigate(`/book?activity=${a.id}`)}>
                            {free > 0 ? "Book" : "Join queue"}
                          </Button>
                        </div>
                        {((a.playerRates?.length ?? 0) > 0 || (a.durationDiscounts?.length ?? 0) > 0) && (
                          <ul className="tabular mt-3 flex flex-wrap gap-1.5 text-sm">
                            {(a.playerRates ?? []).map((r) => (
                              <li key={`p${r.players}`} className="rounded-lg border border-border px-2.5 py-1 text-foreground">
                                {r.players} {r.players === 1 ? "player" : "players"}{" "}
                                <span className="text-muted-foreground">{formatCurrency(r.rate)}{rateUnit(a)}</span>
                              </li>
                            ))}
                            {(a.durationDiscounts ?? []).map((d) => (
                              <li key={`d${d.minMinutes}`} className="rounded-lg bg-free/10 px-2.5 py-1 text-foreground">
                                {formatMinutes(d.minMinutes)}+ <span className="font-semibold text-free">{d.percent}% off</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <SetupAndGames features={a.features ?? []} games={a.games ?? []} className="mt-4 border-t border-border pt-4" initialGames={10} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {venue.happyHours.length > 0 && (
              <section aria-labelledby="deals-h">
                <h2 id="deals-h" className={section}>Deals</h2>
                <ul className="mt-3 space-y-2">
                  {venue.happyHours.map((h, i) => {
                    const names = h.activityIds.length
                      ? (activities ?? []).filter((a) => h.activityIds.includes(a.id)).map((a) => a.name).join(", ")
                      : "";
                    return (
                      <li key={i} className="flex items-center justify-between gap-4 rounded-2xl border border-free/30 bg-free/5 px-4 py-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{h.label}</p>
                          <p className="text-sm text-muted-foreground">
                            {formatDays(h.days)}, {formatTime(h.start)} – {formatTime(h.end)}{names ? ` · ${names}` : ""}
                          </p>
                        </div>
                        <span className="tabular shrink-0 font-display text-lg font-bold text-free">{h.percent}% off</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">For bookings that start in these hours. One offer per booking: you get the best one.</p>
              </section>
            )}

            {venue.amenities.length > 0 && (
              <section aria-labelledby="amen-h">
                <h2 id="amen-h" className={section}>At the venue</h2>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  {venue.amenities.map((a) => (
                    <li key={a} className="flex items-center gap-2 text-sm text-foreground">
                      <Check className="h-4 w-4 shrink-0 text-free" aria-hidden />
                      {a}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {venue.rules.length > 0 && (
              <section aria-labelledby="rules-h">
                <h2 id="rules-h" className={section}>House rules</h2>
                <ul className="mt-3 space-y-2">
                  {venue.rules.map((r) => (
                    <li key={r} className="flex gap-2.5 text-sm leading-relaxed text-foreground">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
                      {r}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {venue.faq.length > 0 && (
              <section aria-labelledby="faq-h">
                <h2 id="faq-h" className={section}>Questions</h2>
                <Accordion type="multiple" className="mt-1">
                  {venue.faq.map((f, i) => (
                    <AccordionItem key={i} value={`q${i}`}>
                      <AccordionTrigger className="text-left text-[15px]">{f.q}</AccordionTrigger>
                      <AccordionContent className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </section>
            )}
          </div>

          {/* Hours (side column on desktop) */}
          <aside className="mt-9 space-y-6 lg:mt-0">
            {venue.hours && (
              <section aria-labelledby="hours-h" className="rounded-2xl border border-border bg-card p-4">
                <h2 id="hours-h" className={section}>Opening hours</h2>
                <OpenNow hours={venue.hours} timezone={venue.timezone} className="mt-1" />
                <table className="mt-3 w-full text-sm">
                  <tbody>
                    {venue.hours.map((d, i) => (
                      <tr key={DAYS[i]} className={cn(i === today && "font-semibold text-foreground")}>
                        <th scope="row" className={cn("py-1 pr-3 text-left font-normal", i === today ? "font-semibold text-foreground" : "text-muted-foreground")}>
                          {DAYS[i]}
                          {i === today && <span className="sr-only"> (today)</span>}
                        </th>
                        <td className={cn("tabular py-1 text-right", d.closed ? "text-muted-foreground" : "text-foreground")}>{formatDayHours(d)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            <Link
              to="/"
              className="group hidden items-center justify-between rounded-2xl bg-primary px-5 py-4 font-semibold text-primary-foreground transition-opacity hover:opacity-90 lg:flex"
            >
              See what's free now
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </aside>
        </div>

        <div className="px-5 pt-10 md:px-0 lg:hidden">
          <Button className="h-12 w-full rounded-2xl" onClick={() => navigate("/")}>
            See what's free now
          </Button>
        </div>
      </div>
    </div>
  );
}
