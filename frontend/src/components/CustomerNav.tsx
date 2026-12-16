import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Gamepad2, UtensilsCrossed, Ticket, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { initials, contactOf, useCustomer } from '@/lib/customerAuth';
import { getQRContext } from '@/lib/qr-context';
import { VenueChip } from '@/components/VenueGate';

/** Routes that show the bottom tab bar. Flows with their own action bar (book, pay, checkout) don't. */
export const TAB_ROUTES = ['/', '/menu', '/my-bookings', '/view-booking', '/venues', '/venue'];

function readSession(): any | null {
  try {
    const raw = sessionStorage.getItem('currentSession');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatLeft(ms: number) {
  if (ms <= 0) return '0:00';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** "Now playing" strip: follows the customer around the app while a session is live. */
function NowPlaying({ compact = false }: { compact?: boolean }) {
  const [session, setSession] = useState<any | null>(readSession);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      setSession(readSession());
    }, 1000);
    return () => clearInterval(t);
  }, []);

  if (!session?.endTime) return null;
  const held = session.status === 'scheduled';
  const left = new Date(held ? session.checkInBy || session.startTime : session.endTime).getTime() - now;
  const paused = session.status === 'paused' || !!session.currentPauseStart;
  if (left <= 0 && !paused && !held) return null;
  const low = !held && left < 5 * 60 * 1000;
  const name = String(session.activityName || session.activityId || 'Your session')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (l: string) => l.toUpperCase());

  if (compact) {
    return (
      <Link
        to="/session"
        state={{ session }}
        className="flex items-center gap-2.5 rounded-lg border border-border bg-raised py-1.5 pl-3 pr-3.5 text-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={cn('dot', held ? 'bg-primary' : paused ? 'dot-idle' : low ? 'bg-accent' : 'dot-free live')} aria-hidden />
        <span className="max-w-[10rem] truncate font-medium text-foreground">{name}</span>
        <span className={cn('font-semibold tabular', low && !paused ? 'text-accent' : 'text-foreground')}>
          {held ? `Held ${formatLeft(left)}` : paused ? 'Paused' : formatLeft(left)}
        </span>
      </Link>
    );
  }

  return (
    <Link
      to="/session"
      state={{ session }}
      className="mx-3 mb-2 flex items-center gap-3 rounded-2xl border border-border bg-raised px-4 py-2.5 shadow-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={cn('dot', held ? 'bg-primary' : paused ? 'dot-idle' : low ? 'bg-accent' : 'dot-free live')} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
        <span className="block text-xs text-muted-foreground">{held ? 'Held for you. Check in on arrival' : paused ? 'Paused' : low ? 'Ending soon' : 'Playing now'}</span>
      </span>
      <span className={cn('text-lg font-semibold tabular tracking-tight', low && !paused ? 'text-accent' : 'text-foreground')}>
        {paused ? '--:--' : formatLeft(left)}
      </span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}

export function CustomerNav() {
  const { pathname } = useLocation();
  if (!TAB_ROUTES.includes(pathname)) return null;

  const qr = getQRContext();
  const inVenue = Boolean(qr.tableId || qr.zoneId || qr.branchId);

  const tabs = [
    { to: '/', label: 'Play', icon: Gamepad2, match: (p: string) => p === '/' },
    ...(inVenue ? [{ to: '/menu', label: 'Food', icon: UtensilsCrossed, match: (p: string) => p === '/menu' }] : []),
    { to: '/my-bookings', label: 'Bookings', icon: Ticket, match: (p: string) => p === '/my-bookings' || p === '/view-booking' },
  ];

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
      <div className="mx-auto max-w-lg">
        {pathname !== "/menu" && <NowPlaying />}
      </div>
      <div className="border-t border-border bg-background/90 backdrop-blur-xl supports-[backdrop-filter]:bg-background/75">
        <ul className="mx-auto flex max-w-lg items-stretch justify-around px-2 pt-1.5 pb-safe">
          {tabs.map(({ to, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <li key={to} className="flex-1">
                <Link
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className={cn('flex h-7 w-12 items-center justify-center rounded-lg transition-colors', active && 'bg-primary/15')}>
                    <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 2} />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/** "Sign in" for guests, initials for a signed-in customer (both lead to Bookings). */
export function AccountButton({ className }: { className?: string }) {
  const customer = useCustomer();
  const { pathname } = useLocation();
  if (customer) {
    return (
      <Link
        to="/my-bookings"
        aria-label={`Your bookings, signed in as ${customer.name || contactOf(customer)}`}
        className={cn('flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 font-display text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      >
        {initials(customer.name, customer.email ?? customer.phone)}
      </Link>
    );
  }
  return (
    <Link
      to="/login"
      state={{ from: pathname }}
      className={cn('rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      Sign in
    </Link>
  );
}

/** Desktop top bar for every customer screen (staff screens have their own layouts). */
export function DesktopHeader() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin') || pathname.startsWith('/chef')) return null;

  const qr = getQRContext();
  const inVenue = Boolean(qr.tableId || qr.zoneId || qr.branchId);
  const links = [
    { to: '/', label: 'Play', match: (p: string) => p === '/' || p === '/book' || p === '/queue-status' },
    ...(inVenue ? [{ to: '/menu', label: 'Food', match: (p: string) => p === '/menu' || p === '/checkout' }] : []),
    { to: '/my-bookings', label: 'Bookings', match: (p: string) => p === '/my-bookings' || p === '/view-booking' },
  ];

  return (
    <header className="sticky top-0 z-40 hidden border-b border-border bg-background/80 backdrop-blur-xl lg:block">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-10 px-8">
        <Link to="/" aria-label="Joyrack home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo size="sm" />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          {links.map((l) => {
            const active = l.match(pathname);
            return (
              <Link
                key={l.to}
                to={l.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-md px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'bg-raised text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        {pathname !== '/venues' && <VenueChip className="max-w-[240px]" />}
        <div className="ml-auto flex items-center gap-3">
          {pathname !== '/session' && <NowPlaying compact />}
          <ThemeToggle inline className="text-muted-foreground" />
          {pathname !== '/login' && <AccountButton />}
        </div>
      </div>
    </header>
  );
}

/** Bottom padding a page needs so content clears the tab bar (and now-playing strip). */
export const TAB_BAR_SPACE = 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-16';
