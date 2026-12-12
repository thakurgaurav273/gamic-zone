import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, LogOut, UtensilsCrossed, Gamepad2, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { customerAPI, CustomerBookingItem } from '@/lib/api';
import { CustomerProfile, initials, contactOf, signOutCustomer } from '@/lib/customerAuth';
import { formatCurrency, formatDuration } from '@/lib/types';
import { cn } from '@/lib/utils';

const LIVE = new Set(['active', 'paused', 'scheduled']);

function statusLabel(item: CustomerBookingItem): { text: string; tone: 'live' | 'held' | 'done' | 'warn' | 'muted' } {
  const s = item.status;
  if (item.kind === 'session') {
    if (s === 'scheduled') return { text: 'Held, check in', tone: 'held' };
    if (s === 'active') return { text: 'Playing now', tone: 'live' };
    if (s === 'paused') return { text: 'Paused', tone: 'warn' };
    if (s === 'cancelled') return { text: 'Cancelled', tone: 'muted' };
    return { text: 'Finished', tone: 'done' };
  }
  if (item.kind === 'reservation') {
    if (s === 'pending_payment') return { text: 'Awaiting payment', tone: 'warn' };
    if (s === 'payment_confirmed') return { text: 'In the queue', tone: 'held' };
    if (s === 'expired') return { text: 'Expired', tone: 'muted' };
    if (s === 'cancelled') return { text: 'Cancelled', tone: 'muted' };
    return { text: s.replace(/_/g, ' '), tone: 'muted' };
  }
  if (s === 'ready') return { text: 'Ready', tone: 'live' };
  if (s === 'preparing') return { text: 'Preparing', tone: 'held' };
  if (s === 'served' || s === 'completed') return { text: 'Served', tone: 'done' };
  if (s === 'cancelled') return { text: 'Cancelled', tone: 'muted' };
  return { text: 'Received', tone: 'held' };
}

const toneClass = {
  live: 'bg-free/15 text-free',
  held: 'bg-primary/15 text-primary',
  warn: 'bg-accent/15 text-accent',
  done: 'bg-raised text-muted-foreground',
  muted: 'bg-raised text-muted-foreground',
};

/** Bookings for the signed-in phone number, from the server (every device). */
export function AccountBookings({ customer }: { customer: CustomerProfile }) {
  const navigate = useNavigate();
  const [items, setItems] = useState<CustomerBookingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    customerAPI
      .bookings()
      .then((r) => alive && setItems(r.items))
      .catch((e) => alive && setError(e.message || "Couldn't load your bookings."));
    return () => {
      alive = false;
    };
  }, []);

  const open = (item: CustomerBookingItem) => {
    if (item.kind === 'session' && LIVE.has(item.status)) {
      navigate('/session', { state: { session: { id: item.id } } });
      return;
    }
    navigate(`/view-booking?id=${item.id}`);
  };

  const live = items?.filter((i) => i.kind === 'session' && LIVE.has(i.status)) ?? [];
  const rest = items?.filter((i) => !(i.kind === 'session' && LIVE.has(i.status))) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 font-display text-sm font-bold text-primary">
          {initials(customer.name, customer.email ?? customer.phone)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-foreground">{customer.name || 'Signed in'}</p>
          <p className="tabular truncate text-sm text-muted-foreground">{contactOf(customer)}</p>
        </div>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={signOutCustomer}>
          <LogOut />
          Sign out
        </Button>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {items === null && !error && (
        <div className="space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-[4.5rem] animate-pulse rounded-2xl bg-raised" />)}
        </div>
      )}

      {items && items.length === 0 && (
        <div className="rounded-3xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-display text-base font-bold text-foreground">No bookings with this number yet</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">Book a station and it will show up here, on any device.</p>
          <Button className="mt-6" onClick={() => navigate('/')}>See what's free</Button>
        </div>
      )}

      {live.length > 0 && <BookingList title="Now" items={live} onOpen={open} />}
      {rest.length > 0 && <BookingList title="History" items={rest} onOpen={open} />}
    </div>
  );
}

function BookingList({ title, items, onOpen }: { title: string; items: CustomerBookingItem[]; onOpen: (i: CustomerBookingItem) => void }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2.5 font-display text-[15px] font-bold text-foreground">{title}</h2>
      <ul className="space-y-2.5">
        {items.map((item) => {
          const st = statusLabel(item);
          const Icon = item.kind === 'order' ? UtensilsCrossed : Gamepad2;
          const when = new Date(item.startTime || item.createdAt).toLocaleString('en-IN', {
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
          });
          return (
            <li key={`${item.kind}-${item.id}`}>
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="group flex w-full items-center gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', item.kind === 'order' ? 'bg-accent/15 text-accent' : 'bg-primary/15 text-primary')}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-foreground">{item.title}</span>
                  <span className="tabular mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span className={cn('chip py-0.5', toneClass[st.tone])}>{st.text}</span>
                    <span>{when}</span>
                    {item.unitName && <span>{item.unitName}</span>}
                    {item.durationMinutes ? (
                      <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{formatDuration(item.durationMinutes)}</span>
                    ) : null}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold text-foreground">{formatCurrency(item.amount || 0)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
