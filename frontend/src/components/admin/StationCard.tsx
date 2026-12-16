import { useEffect, useState } from "react";
import { Phone, Plus, Receipt, Pause, Play, UserPlus, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/admin/kit";
import { cn } from "@/lib/utils";

interface StationCardProps {
  station: any;
  session?: any;
  onExtend?: () => void;
  onEndSession?: () => void;
  onAssign?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  /** Name of the first person waiting for this activity, shown on free stations. */
  nextInLine?: string;
}

const pad = (n: number) => n.toString().padStart(2, "0");
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

/** One station on the floor: who's on it, for how long, what they owe, and the counter's actions. */
export function StationCard({ station, session, onExtend, onEndSession, onAssign, onPause, onResume, nextInLine }: StationCardProps) {
  const isPaused = session?.status === "paused" || !!session?.currentPauseStart;
  const isOccupied = station.status === "occupied";
  const inMaintenance = station.status === "maintenance";
  const [elapsed, setElapsed] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!isOccupied || !station.currentCustomer) return;
    const tick = () => {
      const start = new Date(station.currentCustomer.startTime).getTime();
      const pausedMs = (session?.totalPausedDuration || 0) * 60_000;
      const until = isPaused && session?.currentPauseStart ? new Date(session.currentPauseStart).getTime() : Date.now();
      setElapsed(until - start - (isPaused ? 0 : pausedMs));
      if (session?.endTime) setRemaining(new Date(session.endTime).getTime() - until);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [station, session, isPaused, isOccupied]);

  const bill = Math.ceil((elapsed / 3_600_000) * (station.rate || 0));
  const overtime = remaining !== null && remaining < 0;
  const endingSoon = remaining !== null && remaining >= 0 && remaining < 5 * 60_000;

  return (
    <article
      className={cn(
        "flex h-full min-w-0 flex-col rounded-lg border bg-card",
        isOccupied ? (isPaused ? "border-warning/40" : "border-busy/30") : "border-border"
      )}
    >
      <header className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <h3 className="min-w-0 font-sans text-[0.95rem] font-semibold tracking-normal text-foreground [overflow-wrap:anywhere]">{station.name}</h3>
        {inMaintenance ? (
          <StatusPill tone="muted">
            <Wrench className="h-3 w-3" />
            Maintenance
          </StatusPill>
        ) : isOccupied ? (
          isPaused ? (
            <StatusPill tone="warning">Paused</StatusPill>
          ) : (
            <StatusPill tone="busy">
              <span className="dot dot-busy" />
              Playing
            </StatusPill>
          )
        ) : (
          <StatusPill tone="free">
            <span className="dot dot-free" />
            Free
          </StatusPill>
        )}
      </header>

      {isOccupied && station.currentCustomer ? (
        <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="min-w-0 text-sm font-medium text-foreground [overflow-wrap:anywhere]">
              {station.currentCustomer.name}
              {(station.session as any)?.players > 1 && (
                <span className="ml-1.5 font-normal text-muted-foreground">· {(station.session as any).players} players</span>
              )}
            </p>
            {station.currentCustomer.phone && (
              <a
                href={`tel:${station.currentCustomer.phone}`}
                className="tabular inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <Phone className="h-3 w-3" />
                {station.currentCustomer.phone}
              </a>
            )}
          </div>

          <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
            <div>
              <p className="text-xs text-muted-foreground">Played</p>
              <p className={cn("tabular text-2xl font-semibold tracking-tight", isPaused ? "text-muted-foreground" : "text-foreground")}>
                {clock(elapsed)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">{overtime ? "Over by" : "Left"}</p>
              <p
                className={cn(
                  "tabular text-sm font-semibold",
                  overtime ? "text-busy" : endingSoon ? "text-warning" : "text-foreground"
                )}
              >
                {remaining === null ? "–" : clock(Math.abs(remaining))}
              </p>
            </div>
          </div>
          <div className="mt-2 flex justify-between text-xs">
            <span className="text-muted-foreground">₹{station.rate}/hr</span>
            <span className="tabular font-medium text-foreground">Bill so far ₹{bill.toLocaleString("en-IN")}</span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {isPaused ? (
              <Button variant="outline" size="sm" onClick={onResume}>
                <Play />
                Resume
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={onPause}>
                <Pause />
                Pause
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onExtend} disabled={isPaused} title={isPaused ? "Resume first" : undefined}>
              <Plus />
              30 min
            </Button>
            <Button size="sm" onClick={onEndSession}>
              <Receipt />
              Bill
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-end px-4 pb-4 pt-6">
          <p className="mb-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {inMaintenance
              ? "Not bookable until it's back in service."
              : nextInLine
                ? <>Next in line: <span className="font-medium text-foreground">{nextInLine}</span></>
                : `₹${station.rate}/hr, ready for the next player`}
          </p>
          <Button variant={nextInLine ? "default" : "outline"} size="sm" className="w-full min-w-0" onClick={onAssign} disabled={inMaintenance}>
            <UserPlus />
            <span className="truncate">{nextInLine ? `Start ${nextInLine}` : "Start walk-in"}</span>
          </Button>
        </div>
      )}
    </article>
  );
}
