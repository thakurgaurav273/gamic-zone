import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { ApiError, venueAPI, type VenueDetails, type VenueProfileInput } from "@/lib/api";
import { playerLink, setStaffVenue, staffVenue } from "@/lib/venue";
import {
  DAYS, defaultHours, displayPhone, formatDayHours, photoSrc, type DayHours, type FaqItem, type VenuePhoto,
} from "@/lib/venueProfile";
import { resizeImage } from "@/lib/imageResize";
import { ErrorState, LoadingCards, PageHeader, Panel, loadErrorMessage } from "@/components/admin/kit";
import { Field } from "@/components/auth/AuthShell";
import { cn } from "@/lib/utils";

const AMENITY_SUGGESTIONS = [
  "AC", "Free Wi-Fi", "Parking", "Food & drinks", "Private rooms", "Washroom", "Smoking zone",
  "UPI & cards", "Lockers", "Wheelchair access", "Open late",
];

const FAQ_STARTERS: FaqItem[] = [
  { q: "Do I need to book ahead?", a: "Walk-ins are welcome. On Friday and Saturday evenings booking ahead is the safest way to get a station." },
  { q: "Can I bring my own controller or headset?", a: "Yes, bring your own. We also have controllers and headsets at every station." },
  { q: "Is there an age limit?", a: "" },
  { q: "Can I cancel or move my booking?", a: "" },
];

const MAX_PHOTOS = 12;

type Form = {
  name: string;
  address: string;
  about: string;
  phone: string;
  whatsapp: string;
  email: string;
  instagram: string;
  mapUrl: string;
  showHours: boolean;
  hours: DayHours[];
  amenities: string[];
  rules: string;
  faq: FaqItem[];
};

const toForm = (v: VenueDetails): Form => ({
  name: v.name,
  address: v.address ?? "",
  about: v.about ?? "",
  phone: v.phone ? displayPhone(v.phone) : "",
  whatsapp: v.whatsapp ? displayPhone(v.whatsapp) : "",
  email: v.email ?? "",
  instagram: v.instagram ? `@${v.instagram}` : "",
  mapUrl: v.mapUrl ?? "",
  showHours: Boolean(v.hours),
  hours: v.hours ?? defaultHours(),
  amenities: v.amenities,
  rules: v.rules.join("\n"),
  faq: v.faq,
});

const toInput = (f: Form): VenueProfileInput => ({
  name: f.name,
  address: f.address,
  about: f.about,
  phone: f.phone,
  whatsapp: f.whatsapp,
  email: f.email,
  instagram: f.instagram,
  mapUrl: f.mapUrl,
  hours: f.showHours ? f.hours : null,
  amenities: f.amenities,
  rules: f.rules.split("\n").map((l) => l.trim()).filter(Boolean),
  faq: f.faq.filter((x) => x.q.trim() || x.a.trim()),
});

const overnight = (d: DayHours) => !d.closed && d.close <= d.open;

function Photos({ photos, onChange }: { photos: VenuePhoto[]; onChange: (p: VenuePhoto[]) => void }) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - photos.length;
    const list = Array.from(files).slice(0, room);
    if (files.length > room) toast({ title: `Only ${room} more ${room === 1 ? "photo fits" : "photos fit"}`, description: `A venue page holds up to ${MAX_PHOTOS} photos.` });
    let current = photos;
    setUploading({ done: 0, total: list.length });
    for (const [i, file] of list.entries()) {
      try {
        const blob = await resizeImage(file);
        const photo = await venueAPI.uploadPhoto(blob);
        current = [...current, photo];
        onChange(current);
      } catch (e) {
        toast({ title: `Couldn't add ${file.name}`, description: loadErrorMessage(e), variant: "destructive" });
      }
      setUploading({ done: i + 1, total: list.length });
    }
    setUploading(null);
    if (input.current) input.current.value = "";
  };

  const run = async (fn: () => Promise<{ photos: VenuePhoto[] }>) => {
    setBusy(true);
    try {
      onChange((await fn()).photos);
    } catch (e) {
      toast({ title: "Couldn't update photos", description: loadErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...photos];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
    run(() => venueAPI.reorderPhotos(next.map((p) => p.id)));
  };

  return (
    <Panel
      title="Photos"
      description={`The first photo is the cover, also shown in the venue list. Up to ${MAX_PHOTOS}. Saved as soon as you add them.`}
      actions={
        <>
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} />
          <Button size="sm" variant="outline" disabled={!!uploading || photos.length >= MAX_PHOTOS} onClick={() => input.current?.click()}>
            {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
            {uploading ? `Adding ${uploading.done + 1} of ${uploading.total}` : "Add photos"}
          </Button>
        </>
      }
    >
      {photos.length === 0 && !uploading ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 py-10 text-center transition-colors hover:border-primary/50"
        >
          <ImagePlus className="h-6 w-6 text-muted-foreground" />
          <span className="mt-2 font-medium text-foreground">Add photos of your venue</span>
          <span className="mt-1 text-sm text-muted-foreground">The setup, the lounge, the entrance. Photos are the first thing players look at.</span>
        </button>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p.id} className="overflow-hidden rounded-lg border border-border bg-background">
              <div className="relative aspect-[4/3]">
                <img src={photoSrc(p.url)} alt={p.caption || `Photo ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                {i === 0 && <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">Cover</span>}
              </div>
              <div className="space-y-2 p-2">
                <Input
                  defaultValue={p.caption ?? ""}
                  placeholder="Caption (optional)"
                  aria-label={`Caption for photo ${i + 1}`}
                  maxLength={120}
                  className="h-8 text-xs"
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (p.caption ?? "")) run(() => venueAPI.captionPhoto(p.id, v));
                  }}
                />
                <div className="flex items-center justify-between">
                  <div className="flex">
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={busy || i === 0} aria-label="Move earlier" onClick={() => move(i, -1)}>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={busy || i === photos.length - 1} aria-label="Move later" onClick={() => move(i, 1)}>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    disabled={busy}
                    aria-label={`Remove photo ${i + 1}`}
                    onClick={() => run(() => venueAPI.deletePhoto(p.id))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
          {uploading && Array.from({ length: uploading.total - uploading.done }).map((_, i) => (
            <li key={`up${i}`} className="aspect-[4/3] animate-pulse rounded-lg bg-raised" aria-hidden />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Hours({ form, set }: { form: Form; set: (f: Partial<Form>) => void }) {
  const setDay = (i: number, d: Partial<DayHours>) => set({ hours: form.hours.map((h, j) => (j === i ? { ...h, ...d } : h)) });
  return (
    <Panel
      title="Opening hours"
      description="Players see whether you're open right now."
      actions={
        <label className="flex items-center gap-2 text-sm text-foreground">
          <Switch checked={form.showHours} onCheckedChange={(v) => set({ showHours: v })} aria-label="Show opening hours" />
          Show hours
        </label>
      }
    >
      {form.showHours ? (
        <div className="space-y-2">
          {form.hours.map((d, i) => (
            <div key={DAYS[i]} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="w-24 text-sm font-medium text-foreground">{DAYS[i]}</span>
              <Switch checked={!d.closed} onCheckedChange={(open) => setDay(i, { closed: !open })} aria-label={`Open on ${DAYS[i]}`} />
              {d.closed ? (
                <span className="text-sm text-muted-foreground">Closed</span>
              ) : (
                <>
                  <Input type="time" value={d.open} onChange={(e) => setDay(i, { open: e.target.value })} className="h-9 w-[7.5rem]" aria-label={`${DAYS[i]} opens`} />
                  <span className="text-sm text-muted-foreground">to</span>
                  <Input type="time" value={d.close} onChange={(e) => setDay(i, { close: e.target.value })} className="h-9 w-[7.5rem]" aria-label={`${DAYS[i]} closes`} />
                  {overnight(d) && <span className="text-xs text-muted-foreground">next day</span>}
                </>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 px-0 text-primary hover:bg-transparent"
            onClick={() => set({ hours: form.hours.map(() => ({ ...form.hours[0] })) })}
          >
            Use Monday's hours ({formatDayHours(form.hours[0])}) every day
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Hours are hidden. Turn them on to show “Open now” to players.</p>
      )}
    </Panel>
  );
}

function Amenities({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState("");
  const has = (a: string) => value.some((v) => v.toLowerCase() === a.toLowerCase());
  const toggle = (a: string) => onChange(has(a) ? value.filter((v) => v.toLowerCase() !== a.toLowerCase()) : [...value, a]);
  const extra = value.filter((v) => !AMENITY_SUGGESTIONS.some((s) => s.toLowerCase() === v.toLowerCase()));
  const addCustom = () => {
    const t = custom.trim();
    if (t && !has(t)) onChange([...value, t]);
    setCustom("");
  };
  return (
    <Panel title="At the venue" description="Tap what you have.">
      <div className="flex flex-wrap gap-2">
        {[...AMENITY_SUGGESTIONS, ...extra].map((a) => {
          const on = has(a);
          return (
            <button
              key={a}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(a)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/40"
              )}
            >
              {a}
              {on && extra.includes(a) && <X className="h-3 w-3" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex max-w-sm gap-2">
        <Input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Something else, e.g. Board games"
          aria-label="Add something else"
          maxLength={80}
        />
        <Button type="button" variant="outline" onClick={addCustom} disabled={!custom.trim()}>
          Add
        </Button>
      </div>
    </Panel>
  );
}

function Faq({ value, onChange }: { value: FaqItem[]; onChange: (v: FaqItem[]) => void }) {
  const unused = FAQ_STARTERS.filter((s) => !value.some((v) => v.q === s.q));
  const setItem = (i: number, d: Partial<FaqItem>) => onChange(value.map((f, j) => (j === i ? { ...f, ...d } : f)));
  return (
    <Panel
      title="Questions players ask"
      description="Answer them once here instead of on the phone."
      actions={
        <Button type="button" size="sm" variant="outline" disabled={value.length >= 15} onClick={() => onChange([...value, { q: "", a: "" }])}>
          <Plus />
          Add a question
        </Button>
      }
    >
      {value.length > 0 && (
        <ol className="space-y-4">
          {value.map((f, i) => (
            <li key={i} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex gap-2">
                <Input value={f.q} onChange={(e) => setItem(i, { q: e.target.value })} placeholder="Question" aria-label={`Question ${i + 1}`} maxLength={150} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <Textarea value={f.a} onChange={(e) => setItem(i, { a: e.target.value })} placeholder="Answer" aria-label={`Answer ${i + 1}`} rows={2} maxLength={600} />
            </li>
          ))}
        </ol>
      )}
      {unused.length > 0 && (
        <div className={cn(value.length > 0 && "mt-4")}>
          <p className="text-xs text-muted-foreground">Common ones:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {unused.map((s) => (
              <button
                key={s.q}
                type="button"
                onClick={() => onChange([...value, s])}
                className="rounded-lg border border-dashed border-border px-3 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
              >
                + {s.q}
              </button>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

/** Admins fill in the public venue page: photos, contact, hours, amenities, rules and FAQ. */
export default function VenuePage() {
  const { toast } = useToast();
  const [venue, setVenue] = useState<VenueDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ field?: string; message: string } | null>(null);

  const load = useCallback(() => {
    setError(null);
    venueAPI
      .get()
      .then((v) => {
        setVenue(v);
        const f = toForm(v);
        setForm(f);
        setSaved(JSON.stringify(toInput(f)));
      })
      .catch((e) => setError(loadErrorMessage(e)));
  }, []);
  useEffect(load, [load]);

  const dirty = useMemo(() => !!form && JSON.stringify(toInput(form)) !== saved, [form, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (d: Partial<Form>) => setForm((f) => (f ? { ...f, ...d } : f));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setProblem(null);
    try {
      const out = await venueAPI.update(toInput(form));
      const next = { ...venue!, ...out };
      setVenue(next);
      const f = toForm(next);
      setForm(f);
      setSaved(JSON.stringify(toInput(f)));
      const current = staffVenue();
      if (current && current.name !== out.name) setStaffVenue({ ...current, name: out.name });
      toast({ title: "Venue page saved", description: "Players see the changes within a minute." });
    } catch (e) {
      setProblem({ field: e instanceof ApiError ? e.body?.field : undefined, message: loadErrorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState title="Couldn't load your venue" message={error} onRetry={load} />;
  if (!venue || !form) return <LoadingCards count={3} />;

  const fieldError = (name: string) => (problem?.field === name ? problem.message : undefined);
  const link = `${playerLink(venue.slug).replace("/?v=", "/venue?v=")}`;

  return (
    <div className="pb-24">
      <PageHeader
        title="Venue page"
        description="What players see before they come over: photos, how to reach you, when you're open, and what to expect."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={link} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              View page
            </a>
          </Button>
        }
      />

      <div className="space-y-5">
        <Photos photos={venue.photos} onChange={(photos) => setVenue((v) => (v ? { ...v, photos } : v))} />

        <Panel title="Basics">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Venue name" htmlFor="vp-name">
              <Input id="vp-name" value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} />
            </Field>
            <Field label="Address" htmlFor="vp-address" hint="Area and city at least, so players can find you.">
              <Input id="vp-address" value={form.address} onChange={(e) => set({ address: e.target.value })} maxLength={200} placeholder="2nd floor, 80 Feet Road, Koramangala, Bengaluru" />
            </Field>
            <div className="md:col-span-2">
              <Field label="About" htmlFor="vp-about" hint={`${form.about.length} / 1500. What makes your place worth the trip?`}>
                <Textarea
                  id="vp-about"
                  rows={4}
                  value={form.about}
                  onChange={(e) => set({ about: e.target.value })}
                  maxLength={1500}
                  placeholder="10 RTX 4060 rigs on 240Hz screens, 4 PS5 stations with 65-inch TVs and a private room for squads. Cold coffee, momos and Maggi at your seat."
                />
              </Field>
            </div>
          </div>
        </Panel>

        <Panel title="How players reach you" description="Each one becomes a button on your page. Leave out what you don't use.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Phone" htmlFor="vp-phone" hint={fieldError("phone")}>
              <Input id="vp-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="98765 43210" />
            </Field>
            <Field label="WhatsApp" htmlFor="vp-wa" hint={fieldError("whatsapp") ?? "A 10-digit Indian number works, or include the country code."}>
              <Input id="vp-wa" type="tel" inputMode="tel" value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="98765 43210" />
            </Field>
            <Field label="Instagram" htmlFor="vp-ig" hint={fieldError("instagram")}>
              <Input id="vp-ig" value={form.instagram} onChange={(e) => set({ instagram: e.target.value })} placeholder="@yourcafe" />
            </Field>
            <Field label="Email" htmlFor="vp-email" hint={fieldError("email")}>
              <Input id="vp-email" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="hello@yourcafe.in" />
            </Field>
            <div className="md:col-span-2">
              <Field
                label="Google Maps link"
                htmlFor="vp-map"
                hint={fieldError("mapUrl") ?? "In Google Maps: your place → Share → Copy link. Without one, Directions searches your name and address."}
              >
                <Input id="vp-map" type="url" inputMode="url" value={form.mapUrl} onChange={(e) => set({ mapUrl: e.target.value })} placeholder="https://maps.app.goo.gl/..." />
              </Field>
            </div>
          </div>
        </Panel>

        <Hours form={form} set={set} />
        <Amenities value={form.amenities} onChange={(amenities) => set({ amenities })} />

        <Panel title="House rules" description="One per line. Shown as a list on your page.">
          <Textarea
            rows={5}
            aria-label="House rules"
            value={form.rules}
            onChange={(e) => set({ rules: e.target.value })}
            placeholder={"No outside food at the stations\nUnder 14s with an adult\nTime starts at check-in; late arrivals don't extend it"}
          />
          {fieldError("rules") && <p className="mt-1.5 text-xs text-destructive">{fieldError("rules")}</p>}
        </Panel>

        <Faq value={form.faq} onChange={(faq) => set({ faq })} />

        <p className="text-sm text-muted-foreground">
          Setup details and game lists are set per activity in <a href="/admin/services" className="font-medium text-primary underline-offset-4 hover:underline">Stations &amp; pricing</a>.
        </p>
      </div>

      {/* Save bar */}
      <div
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur transition-transform lg:left-60",
          dirty || problem ? "translate-y-0" : "invisible translate-y-full"
        )}
        aria-hidden={!(dirty || problem)}
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-3 px-4 py-3 sm:px-6">
          {problem ? (
            <p role="alert" className="mr-auto text-sm text-destructive">{problem.message}</p>
          ) : (
            <p className="mr-auto text-sm text-muted-foreground">You have unsaved changes.</p>
          )}
          <Button variant="ghost" disabled={saving} onClick={() => { setForm(toForm(venue)); setProblem(null); }}>
            Discard
          </Button>
          <Button disabled={saving || !dirty} onClick={save}>
            {saving && <Loader2 className="animate-spin" />}
            Save changes
          </Button>
        </div>
      </div>
    </div>
  );
}
