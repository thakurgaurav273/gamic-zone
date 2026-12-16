import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { venueAPI } from "@/lib/api";
import { formatDays, formatTime, type HappyHour } from "@/lib/venueProfile";
import { Panel, loadErrorMessage } from "@/components/admin/kit";
import { cn } from "@/lib/utils";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const blank = (): HappyHour => ({ label: "Happy hours", days: [0, 1, 2, 3, 4], start: "12:00", end: "16:00", percent: 20, activityIds: [] });

/**
 * Venue-wide time-based discounts ("weekday afternoons 30% off"). Applies by the booking's start time; never stacks
 * with a longer-session discount (the bigger one wins). Saved on its own, separate from the activity forms.
 */
export function HappyHoursPanel({ activities }: { activities: { id: string; name: string }[] }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<HappyHour[] | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    venueAPI
      .get()
      .then((v) => {
        setRows(v.happyHours ?? []);
        setSaved(JSON.stringify(v.happyHours ?? []));
      })
      .catch((e) => setError(loadErrorMessage(e)));
  }, []);

  const dirty = useMemo(() => rows !== null && JSON.stringify(rows) !== saved, [rows, saved]);
  const set = (i: number, d: Partial<HappyHour>) => setRows((r) => r!.map((h, j) => (j === i ? { ...h, ...d } : h)));

  const save = async () => {
    if (!rows) return;
    setSaving(true);
    setError(null);
    try {
      const out = await venueAPI.update({ happyHours: rows });
      setRows(out.happyHours);
      setSaved(JSON.stringify(out.happyHours));
      toast({ title: "Happy hours saved", description: "New bookings get them right away." });
    } catch (e) {
      setError(loadErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Happy hours"
      description="A discount for bookings that start in a time window. If a longer-session discount is bigger, players get that one instead; offers never add up."
      actions={
        <Button size="sm" variant="outline" disabled={!rows || rows.length >= 10} onClick={() => setRows((r) => [...(r ?? []), blank()])}>
          <Plus />
          Add happy hours
        </Button>
      }
    >
      {rows === null && !error ? (
        <div className="h-12 animate-pulse rounded-lg bg-raised" />
      ) : rows && rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None yet. Quiet afternoons are the usual one: for example weekdays 12 pm to 4 pm, 30% off.
        </p>
      ) : (
        <ul className="space-y-4">
          {rows?.map((h, i) => (
            <li key={i} className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={h.label}
                  onChange={(e) => set(i, { label: e.target.value })}
                  aria-label="Name"
                  maxLength={40}
                  className="h-9 w-48"
                />
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={90}
                    value={h.percent}
                    onChange={(e) => set(i, { percent: Number(e.target.value) })}
                    aria-label="Percent off"
                    className="h-9 w-20"
                  />
                  <span className="text-sm text-muted-foreground">% off</span>
                </div>
                <Button variant="ghost" size="icon" className="ml-auto h-9 w-9" aria-label={`Remove ${h.label}`} onClick={() => setRows((r) => r!.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex gap-1" role="group" aria-label="Days">
                  {DAY_LETTERS.map((l, d) => {
                    const on = h.days.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={DAY_NAMES[d]}
                        title={DAY_NAMES[d]}
                        onClick={() => set(i, { days: on ? h.days.filter((x) => x !== d) : [...h.days, d].sort() })}
                        className={cn(
                          "h-8 w-8 rounded-md border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/40"
                        )}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <Input type="time" value={h.start} onChange={(e) => set(i, { start: e.target.value })} aria-label="Starts" className="h-9 w-[7.5rem]" />
                  <span className="text-sm text-muted-foreground">to</span>
                  <Input type="time" value={h.end} onChange={(e) => set(i, { end: e.target.value })} aria-label="Ends" className="h-9 w-[7.5rem]" />
                </div>
              </div>
              {activities.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted-foreground">For</span>
                  {activities.map((a) => {
                    const on = h.activityIds.length === 0 || h.activityIds.includes(a.id);
                    const toggle = () => {
                      const current = h.activityIds.length === 0 ? activities.map((x) => x.id) : h.activityIds;
                      const next = on ? current.filter((x) => x !== a.id) : [...current, a.id];
                      set(i, { activityIds: next.length === activities.length ? [] : next });
                    };
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={on}
                        onClick={toggle}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs transition-colors",
                          on ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground"
                        )}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {h.days.length ? formatDays(h.days) : "No days picked"}, {formatTime(h.start)} – {formatTime(h.end)}: {h.percent}% off
                {h.activityIds.length ? ` ${activities.filter((a) => h.activityIds.includes(a.id)).map((a) => a.name).join(", ")}` : " everything"}
              </p>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {dirty && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={() => setRows(JSON.parse(saved))}>Discard</Button>
          <Button disabled={saving} onClick={save}>
            {saving && <Loader2 className="animate-spin" />}
            Save happy hours
          </Button>
        </div>
      )}
    </Panel>
  );
}
