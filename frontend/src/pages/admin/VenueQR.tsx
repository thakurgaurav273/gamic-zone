import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { activitiesAPI, venueAPI, type VenueDetails } from "@/lib/api";
import { qrLink, setStaffVenue, staffVenue } from "@/lib/venue";
import { EmptyState, ErrorState, LoadingCards, PageHeader, Panel, loadErrorMessage } from "@/components/admin/kit";
import { Field, Notice } from "@/components/auth/AuthShell";
import { Link } from "react-router-dom";
import { Gamepad2 } from "lucide-react";

const QR_OPTS = { margin: 1, width: 640, errorCorrectionLevel: "M" as const, color: { dark: "#0B0D17", light: "#FFFFFF" } };

function useQr(text: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    let alive = true;
    QRCode.toDataURL(text, QR_OPTS).then((d) => alive && setSrc(d));
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

const fileName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function download(src: string, name: string) {
  const a = document.createElement("a");
  a.href = src;
  a.download = `${fileName(name)}-qr.png`;
  a.click();
}

const shortLink = (url: string) => url.replace(/^https?:\/\//, "").replace(/&(branch|table)=[^&]+/, "");

/** The entrance poster: what a passer-by sees outside the café. */
function Poster({ venue, src, link }: { venue: VenueDetails; src: string | null; link: string }) {
  return (
    <div className="mx-auto flex w-full max-w-[360px] flex-col items-center rounded-lg bg-white px-8 pb-7 pt-8 text-center text-[#0B0D17] shadow-sm print:max-w-none print:shadow-none">
      <p className="text-[1.6rem] font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]">{venue.name}</p>
      {venue.address && <p className="mt-1 text-sm text-[#4A5066] [overflow-wrap:anywhere]">{venue.address}</p>}
      <p className="mt-5 text-base font-medium">Scan to see what's free and book</p>
      <div className="mt-4 w-full max-w-[240px]">
        {src ? <img src={src} alt={`QR code for ${venue.name}`} className="h-auto w-full" /> : <div className="aspect-square w-full animate-pulse rounded bg-[#EEF0F5]" />}
      </div>
      <p className="mt-4 text-xs text-[#4A5066] [overflow-wrap:anywhere]">or open {shortLink(link)}</p>
      <p className="mt-5 text-[0.7rem] font-semibold tracking-wide text-[#4A5066]">Bookings by Joyrack</p>
    </div>
  );
}

function StationCode({ venueSlug, unit, activity, onPrintable }: { venueSlug: string; unit: any; activity: any; onPrintable?: boolean }) {
  const link = qrLink(venueSlug, { unitId: unit.id });
  const src = useQr(link);
  return (
    <div className="flex flex-col items-center rounded-lg border border-border bg-card p-4 text-center print:break-inside-avoid print:border-[#D5D8E2] print:bg-white print:text-[#0B0D17]">
      <p className="font-semibold text-foreground [overflow-wrap:anywhere] print:text-[#0B0D17]">{unit.name}</p>
      <p className="text-xs text-muted-foreground print:text-[#4A5066]">{activity.name}</p>
      <div className="mt-3 w-full max-w-[150px] rounded bg-white p-1.5">
        {src ? <img src={src} alt={`QR code for ${unit.name}`} className="h-auto w-full" /> : <div className="aspect-square w-full animate-pulse rounded bg-[#EEF0F5]" />}
      </div>
      <p className="mt-2 text-xs text-muted-foreground print:text-[#4A5066]">Scan to play or order food</p>
      {!onPrintable && src && (
        <Button variant="ghost" size="sm" className="mt-2 print:hidden" onClick={() => download(src, `${activity.name} ${unit.name}`)}>
          <Download />
          PNG
        </Button>
      )}
    </div>
  );
}

export default function VenueQR() {
  const { toast } = useToast();
  const [venue, setVenue] = useState<VenueDetails | null>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [printing, setPrinting] = useState<"poster" | "stations" | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [v, acts] = await Promise.all([venueAPI.get(), activitiesAPI.getAll()]);
      setVenue(v);
      setName(v.name);
      setAddress(v.address ?? "");
      setActivities(acts || []);
      setLoadError(null);
    } catch (e) {
      setLoadError(loadErrorMessage(e));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const entrance = venue ? qrLink(venue.slug, { branchId: venue.branchId }) : null;
  const posterSrc = useQr(entrance);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 300); // let the QR images render first
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg(null);
    setSaving(true);
    try {
      const r = await venueAPI.update({ name: name.trim(), address: address.trim() });
      setVenue((v) => (v ? { ...v, name: r.name, address: r.address } : v));
      const sv = staffVenue();
      if (sv) setStaffVenue({ ...sv, name: r.name });
      setSaveMsg({ tone: "success", text: "Saved. Posters and the venue list show the new details." });
    } catch (err) {
      setSaveMsg({ tone: "error", text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    if (!entrance) return;
    try {
      await navigator.clipboard.writeText(entrance.replace(/&branch=[^&]+/, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Copy this link", description: entrance });
    }
  };

  const stations = activities.flatMap((a) => (a.units || []).map((u: any) => ({ unit: u, activity: a })));
  const dirty = venue && (name.trim() !== venue.name || address.trim() !== (venue.address ?? ""));

  if (loadError && !venue) return <ErrorState message={loadError} onRetry={load} />;
  if (!venue) return <LoadingCards count={2} />;

  return (
    <div className="space-y-8">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .print-root, .print-root * { visibility: visible !important; }
        .print-root { position: absolute; inset: 0; padding: 12mm; background: #fff; }
        @page { margin: 8mm; }
      }`}</style>

      <PageHeader
        title="Venue & QR codes"
        description="Your details as players see them, and QR codes generated from them. Print the poster for your entrance and a code for each station."
      />

      <Panel title="Venue details" description="Shown in the player app, the venue list and on your posters.">
        <form onSubmit={save} className="grid max-w-xl gap-4" noValidate>
          {saveMsg && <Notice tone={saveMsg.tone}>{saveMsg.text}</Notice>}
          <Field label="Venue name" htmlFor="venue-name">
            <Input id="venue-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field label="Area and city" htmlFor="venue-address" hint="Helps players find you in the venue list, e.g. “Koramangala, Bengaluru”.">
            <Input id="venue-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} />
          </Field>
          <div>
            <Button type="submit" disabled={saving || !dirty || name.trim().length < 2}>
              {saving ? "Saving…" : "Save details"}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel
        title="Entrance poster"
        description="For outside the café or at the counter. Players who scan it see what's free and book; their time starts as soon as they pay."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={copy}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button variant="outline" size="sm" disabled={!posterSrc} onClick={() => posterSrc && download(posterSrc, venue.name)}>
              <Download />
              QR image
            </Button>
            <Button size="sm" disabled={!posterSrc} onClick={() => setPrinting("poster")}>
              <Printer />
              Print poster
            </Button>
          </>
        }
      >
        <div className="rounded-lg bg-raised p-6">
          <Poster venue={venue} src={posterSrc} link={entrance!} />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          The link in the QR code: <span className="font-mono [overflow-wrap:anywhere]">{entrance}</span>
        </p>
      </Panel>

      <Panel
        title="Station codes"
        description="One per table, console or rig. Players who scan it at their station book that station's activity and order food to it."
        actions={
          stations.length > 0 ? (
            <Button size="sm" onClick={() => setPrinting("stations")}>
              <Printer />
              Print all ({stations.length})
            </Button>
          ) : undefined
        }
      >
        {stations.length === 0 ? (
          <EmptyState
            compact
            icon={Gamepad2}
            title="No stations yet"
            body="Each station you add gets its own QR code here automatically."
            action={
              <Button asChild size="sm">
                <Link to="/admin/services">Add stations</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {stations.map(({ unit, activity }) => (
              <StationCode key={unit.id} venueSlug={venue.slug} unit={unit} activity={activity} />
            ))}
          </div>
        )}
      </Panel>

      {printing && (
        <div className="print-root hidden print:block" aria-hidden>
          {printing === "poster" ? (
            <div className="flex min-h-[90vh] items-center justify-center">
              <div className="w-[120mm]">
                <Poster venue={venue} src={posterSrc} link={entrance!} />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-4">
              {stations.map(({ unit, activity }) => (
                <StationCode key={unit.id} venueSlug={venue.slug} unit={unit} activity={activity} onPrintable />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
