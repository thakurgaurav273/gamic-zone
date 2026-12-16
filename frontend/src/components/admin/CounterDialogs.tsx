/**
 * Counter (manual) mode: start a walk-in on a station in a few taps, and end + collect payment for a session.
 * Both go through the same API as the player app, so the floor, the queue and online bookings stay in sync.
 */
import { useEffect, useMemo, useState } from "react";
import { Banknote, Smartphone, CreditCard, Clock } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, queueAPI, sessionsAPI } from "@/lib/api";
import { useQuotes } from "@/hooks/useQuotes";
import { Notice } from "@/components/auth/AuthShell";
import { cn } from "@/lib/utils";

export interface WaitingHead {
  reservationId: string;
  name: string;
  position: number;
  minutes: number;
  durationMinutes?: number;
}

type Pay = "later" | "cash" | "upi";

const PAY_OPTIONS: { id: Pay; label: string; icon: typeof Banknote }[] = [
  { id: "later", label: "Collect at end", icon: Clock },
  { id: "cash", label: "Paid cash", icon: Banknote },
  { id: "upi", label: "Paid UPI", icon: Smartphone },
];


const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} hr` : `${(m / 60).toFixed(1)} hr`);

/** Start someone on a specific station. If people are waiting for this activity, offer them the station first. */
export function QuickStartDialog({
  open,
  onOpenChange,
  station,
  activity,
  waitingHead,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  station: { id: string; name: string } | null;
  activity: any;
  waitingHead?: WaitingHead | null;
  onDone: (message: string) => void;
}) {
  const min = activity?.minimumDuration || 30;
  const durations = useMemo(() => Array.from(new Set([min, 60, 90, 120].filter((d) => d >= min))).slice(0, 4), [min]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [pay, setPay] = useState<Pay>("later");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedBy, setBlockedBy] = useState<WaitingHead | null>(null);
  // Set once staff choose to start someone other than the person waiting.
  const [skipped, setSkipped] = useState<WaitingHead | null>(null);
  const [players, setPlayers] = useState(1);
  const playerOptions: { players: number; rate: number }[] = activity?.playerRates ?? [];
  // Same prices the session will be charged (station extra, players, peak, happy hours).
  const { quote } = useQuotes(open ? activity?.id ?? null : null, durations, players, station?.id ?? null);
  const priceFor = (m: number) => {
    const q = quote(m);
    return q ? `₹${q.amount}` : "…";
  };

  useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    setMinutes(durations.includes(60) ? 60 : durations[0]);
    setPay("later");
    setError(null);
    setBlockedBy(waitingHead ?? null);
    setSkipped(null);
    setPlayers(1);
  }, [open, durations, waitingHead]);

  if (!station || !activity) return null;

  const startWalkIn = async (skipQueue = false) => {
    setBusy(true);
    setError(null);
    try {
      await sessionsAPI.create({
        activityId: activity.id,
        unitId: station.id,
        duration: minutes,
        players,
        customerName: name.trim(),
        customerPhone: phone.replace(/\D/g, ""),
        payment: pay === "later" ? undefined : pay,
        skipQueue,
      });
      onOpenChange(false);
      onDone(`${name.trim() || "Walk-in"} started on ${station.name} for ${durLabel(minutes)}.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "queue_waiting" && err.body.waiting) {
        setBlockedBy({ ...err.body.waiting });
      } else {
        setError(err instanceof Error ? err.message : "Couldn't start the session.");
      }
    } finally {
      setBusy(false);
    }
  };

  const startForWaiting = async () => {
    if (!blockedBy) return;
    setBusy(true);
    setError(null);
    try {
      await queueAPI.assign(blockedBy.reservationId, "reservation", station.id);
      onOpenChange(false);
      onDone(`${blockedBy.name} started on ${station.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start their session.");
    } finally {
      setBusy(false);
    }
  };

  const phoneOk = phone === "" || /^\d{10}$/.test(phone);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start {station.name}</DialogTitle>
          <DialogDescription>{activity.name}. The timer starts as soon as you press start.</DialogDescription>
        </DialogHeader>

        {blockedBy ? (
          <div className="space-y-4">
            <Notice tone="info">
              <b>{blockedBy.name}</b> is #{blockedBy.position} in line and has waited {blockedBy.minutes} min. Give them {station.name} first?
            </Notice>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="grid gap-2">
              <Button onClick={startForWaiting} disabled={busy} className="min-w-0">
                <span className="truncate">Start {blockedBy.name}</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setSkipped(blockedBy);
                  setBlockedBy(null);
                }}
                disabled={busy}
              >
                Start someone else instead
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              startWalkIn(Boolean(skipped));
            }}
            noValidate
          >
            {skipped && (
              <Notice tone="info">
                You're skipping {skipped.name} (#{skipped.position} in line). They stay first for the next free station.
              </Notice>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="qs-name" className="text-sm font-medium">
                  Name <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input id="qs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in" autoFocus maxLength={80} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="qs-phone" className="text-sm font-medium">
                  Phone <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="qs-phone"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="10 digits"
                  aria-invalid={!phoneOk}
                />
              </div>
            </div>

            {playerOptions.length > 0 && (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">Players</legend>
                <div className="flex flex-wrap gap-2">
                  {playerOptions.map((o) => (
                    <button
                      key={o.players}
                      type="button"
                      onClick={() => setPlayers(o.players)}
                      aria-pressed={players === o.players}
                      className={cn(
                        "min-w-[3rem] rounded-md border px-3 py-2 text-sm transition-colors",
                        players === o.players ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {o.players}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Time</legend>
              <div className="grid grid-cols-4 gap-2">
                {durations.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setMinutes(d)}
                    aria-pressed={minutes === d}
                    className={cn(
                      "rounded-md border px-2 py-2 text-center text-sm transition-colors",
                      minutes === d ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {durLabel(d)}
                    <span className="tabular block text-xs text-muted-foreground">{priceFor(d)}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Payment</legend>
              <div className="grid grid-cols-3 gap-2">
                {PAY_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPay(p.id)}
                    aria-pressed={pay === p.id}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-md border px-2 py-2 text-xs transition-colors",
                      pay === p.id ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <p.icon className="h-4 w-4" />
                    {p.label}
                  </button>
                ))}
              </div>
            </fieldset>

            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" className="w-full" disabled={busy || !phoneOk}>
              {busy ? "Starting…" : `Start ${durLabel(minutes)}, ${priceFor(minutes)}`}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** End a session, show the final bill, and record how the counter was paid. */
export function BillDialog({
  open,
  onOpenChange,
  session,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  session: { id: string; customerName?: string; unitName?: string; paymentStatus?: string } | null;
  onDone: () => void;
}) {
  const [stage, setStage] = useState<"confirm" | "pay" | "done">("confirm");
  const [bill, setBill] = useState<{ amount: number; minutes?: number; paymentStatus: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStage("confirm");
      setBill(null);
      setError(null);
    }
  }, [open]);

  if (!session) return null;

  const end = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await sessionsAPI.end(session.id);
      const amount = Number(r.finalAmount ?? r.amount ?? r.totalAmount ?? 0);
      const paymentStatus = r.paymentStatus ?? session.paymentStatus ?? "pending";
      setBill({ amount, minutes: r.actualUsageMinutes, paymentStatus });
      setStage(paymentStatus === "paid" || paymentStatus === "offline" ? "done" : "pay");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't end the session.");
    } finally {
      setBusy(false);
    }
  };

  const settle = async (method: "cash" | "upi" | "card") => {
    setBusy(true);
    setError(null);
    try {
      await sessionsAPI.settle(session.id, method);
      setBill((b) => (b ? { ...b, paymentStatus: "offline" } : b));
      setStage("done");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record the payment.");
    } finally {
      setBusy(false);
    }
  };

  const who = session.customerName || "this player";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {stage === "confirm" ? `End ${session.unitName ?? "session"}?` : stage === "pay" ? "Collect payment" : "All settled"}
          </DialogTitle>
          <DialogDescription>
            {stage === "confirm"
              ? `Stops the timer for ${who} and works out the bill for the time played.`
              : stage === "pay"
                ? `${who} hasn't paid yet. How did they pay?`
                : bill?.paymentStatus === "paid"
                  ? "Already paid online. Nothing to collect."
                  : "Payment recorded. It shows in Revenue."}
          </DialogDescription>
        </DialogHeader>

        {bill && (
          <div className="rounded-lg border border-border bg-raised p-4 text-center">
            <p className="text-xs text-muted-foreground">Bill{bill.minutes ? ` for ${bill.minutes} min` : ""}</p>
            <p className="tabular mt-1 text-3xl font-semibold text-foreground">₹{Math.round(bill.amount).toLocaleString("en-IN")}</p>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}

        {stage === "confirm" && (
          <div className="grid gap-2">
            <Button onClick={end} disabled={busy}>
              {busy ? "Ending…" : "End and bill"}
            </Button>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
              Keep playing
            </Button>
          </div>
        )}
        {stage === "pay" && (
          <div className="grid gap-2">
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" onClick={() => settle("cash")} disabled={busy}>
                <Banknote />
                Cash
              </Button>
              <Button variant="outline" onClick={() => settle("upi")} disabled={busy}>
                <Smartphone />
                UPI
              </Button>
              <Button variant="outline" onClick={() => settle("card")} disabled={busy}>
                <CreditCard />
                Card
              </Button>
            </div>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
              Not paid yet
            </Button>
          </div>
        )}
        {stage === "done" && (
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
