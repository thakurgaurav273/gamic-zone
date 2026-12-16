/**
 * Public venue page data and the small helpers around it: opening hours in the venue's time zone, contact links.
 * Pure (no React), so the same logic serves the player page, the home strip and the admin preview.
 */
import { API_BASE_URL } from "@/lib/api";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export interface DayHours {
  closed: boolean;
  open: string; // "HH:MM"
  close: string; // "HH:MM"; <= open means after midnight
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface VenuePhoto {
  id: string;
  url: string; // API path, see photoSrc
  width: number;
  height: number;
  caption: string | null;
}

export interface HappyHour {
  label: string;
  days: number[]; // 0 = Monday
  start: string;
  end: string;
  percent: number;
  activityIds: string[]; // empty = every activity
}

export interface VenueProfile {
  about: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  mapUrl: string | null;
  instagram: string | null;
  hours: DayHours[] | null;
  amenities: string[];
  rules: string[];
  faq: FaqItem[];
  happyHours: HappyHour[];
  photos: VenuePhoto[];
}

export const emptyProfile = (): VenueProfile => ({
  about: null, phone: null, whatsapp: null, email: null, mapUrl: null, instagram: null,
  hours: null, amenities: [], rules: [], faq: [], happyHours: [], photos: [],
});

export const defaultHours = (): DayHours[] => DAYS.map(() => ({ closed: false, open: "11:00", close: "23:00" }));

/** Full URL for a photo path from the API. */
export const photoSrc = (path: string) => `${API_BASE_URL}${path}`;

// ─── Opening hours ──────────────────────────────────────────────────────────

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** "11:00" → "11 am", "23:30" → "11:30 pm", "00:00" → "midnight", "12:00" → "noon". */
export function formatTime(hhmm: string) {
  const min = toMin(hhmm);
  if (min === 0) return "midnight";
  if (min === 12 * 60) return "noon";
  const h = Math.floor(min / 60);
  const m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

export const formatDayHours = (d: DayHours) => (d.closed ? "Closed" : `${formatTime(d.open)} – ${formatTime(d.close)}`);

/** Day of week (0 = Monday) and minutes since midnight, in the venue's time zone. */
export function venueClock(timezone: string | undefined, now = new Date()) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"));
  return { day: day < 0 ? 0 : day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export interface OpenStatus {
  open: boolean;
  /** "Open now", "Closes soon", "Closed" */
  label: string;
  /** "until 11 pm", "opens 11 am tomorrow" */
  detail: string;
  closingSoon: boolean;
}

/**
 * Open right now? A day whose closing time is at or before its opening time runs past midnight, so at 1 am on
 * Saturday the Friday 11 am – 2 am slot still counts.
 */
export function openStatus(hours: DayHours[] | null, timezone?: string, now = new Date()): OpenStatus | null {
  if (!hours || hours.length !== 7) return null;
  const { day, minutes } = venueClock(timezone, now);
  const span = (d: DayHours) => {
    const o = toMin(d.open);
    let c = toMin(d.close);
    if (c <= o) c += 24 * 60;
    return { o, c };
  };

  const today = hours[day];
  const yesterday = hours[(day + 6) % 7];
  let closesAt: string | null = null;
  let minsLeft = 0;
  if (!yesterday.closed) {
    const { o, c } = span(yesterday);
    if (c > 24 * 60 && minutes < c - 24 * 60 && o < 24 * 60) {
      closesAt = yesterday.close;
      minsLeft = c - 24 * 60 - minutes;
    }
  }
  if (!closesAt && !today.closed) {
    const { o, c } = span(today);
    if (minutes >= o && minutes < c) {
      closesAt = today.close;
      minsLeft = c - minutes;
    }
  }
  if (closesAt) {
    const soon = minsLeft <= 60;
    return { open: true, label: soon ? "Closes soon" : "Open now", detail: `until ${formatTime(closesAt)}`, closingSoon: soon };
  }

  // Closed: when does it next open?
  if (!today.closed && minutes < toMin(today.open)) {
    return { open: false, label: "Closed", detail: `opens ${formatTime(today.open)}`, closingSoon: false };
  }
  for (let i = 1; i <= 7; i++) {
    const d = hours[(day + i) % 7];
    if (d.closed) continue;
    const when = i === 1 ? "tomorrow" : DAYS[(day + i) % 7];
    return { open: false, label: "Closed", detail: `opens ${formatTime(d.open)} ${when}`, closingSoon: false };
  }
  return { open: false, label: "Closed", detail: "", closingSoon: false };
}

// ─── Contact links ─────────────────────────────────────────────────────────

export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export const whatsappLink = (number: string, venueName?: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}${venueName ? `?text=${encodeURIComponent(`Hi ${venueName}! I'd like to book a slot.`)}` : ""}`;

export const instagramLink = (handle: string) => `https://instagram.com/${encodeURIComponent(handle)}`;

/** The venue's own map link, else a Google Maps search for name + address. */
export const directionsLink = (name: string, address: string | null, mapUrl: string | null) =>
  mapUrl || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}` : null);

/** Phone as people read it: "98765 43210", "+91 98765 43210". */
export function displayPhone(phone: string) {
  const d = phone.replace(/\D/g, "");
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return phone;
}

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** [0,1,2,3,4] → "Mon–Fri", [5,6] → "Sat, Sun", all seven → "Every day". */
export function formatDays(days: number[]) {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return "Every day";
  const runs: number[][] = [];
  for (const x of d) {
    const last = runs[runs.length - 1];
    if (last && x === last[last.length - 1] + 1) last.push(x);
    else runs.push([x]);
  }
  return runs.map((r) => (r.length >= 3 ? `${SHORT_DAYS[r[0]]}–${SHORT_DAYS[r[r.length - 1]]}` : r.map((x) => SHORT_DAYS[x]).join(", "))).join(", ");
}

/** "3 hr", "90 min", "1 hr 30 min" */
export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h} hr ${r} min` : h ? `${h} hr` : `${r} min`;
};
