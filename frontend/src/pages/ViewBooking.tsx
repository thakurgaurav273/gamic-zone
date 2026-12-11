import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Search, Loader } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TAB_BAR_SPACE } from '@/components/CustomerNav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { sessionsAPI, ordersAPI, reservationsAPI } from '@/lib/api';
import { formatCurrency, formatDuration } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useBookingHistory } from '@/hooks/useBookingHistory';

export default function ViewBooking() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { getBooking } = useBookingHistory();
  
  const bookingId = searchParams.get('id');
  const [inputId, setInputId] = useState(bookingId || '');
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<'session' | 'order' | 'reservation' | null>(null);

  useEffect(() => {
    if (bookingId) {
      handleSearch(bookingId);
    }
  }, [bookingId]);

  const handleSearch = async (id?: string) => {
    const searchId = id || inputId.trim();
    if (!searchId) {
      toast({
        title: 'Missing ID',
        description: 'Please enter a booking or order ID.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const localBooking = getBooking(searchId);
      if (localBooking) {
        setBooking(localBooking);
        setType(localBooking.type === 'reservation' ? 'reservation' : localBooking.type);
        setLoading(false);
        return;
      }

      let found = false;
      try {
        const reservation = await reservationsAPI.getById(searchId);
        setBooking(reservation);
        setType('reservation');
        found = true;
      } catch (reservationError) {
        try {
          const session = await sessionsAPI.getById(searchId);
          setBooking(session);
          setType('session');
          found = true;
        } catch (sessionError) {
          try {
            const order = await ordersAPI.getById(searchId);
            setBooking(order);
            setType('order');
            found = true;
          } catch (orderError) {
            // All failed
            throw new Error('Booking, reservation, or order not found');
          }
        }
      }
    } catch (error: any) {
      toast({
        title: 'Not Found',
        description: error.message || 'Could not find booking, reservation, or order with this ID.',
        variant: 'destructive',
      });
      setBooking(null);
      setType(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSearch();
  };

  const statusInfo = (status: string): { text: string; tone: string } => {
    const map: Record<string, [string, string]> = {
      scheduled: ['Held, check in on arrival', 'bg-primary/15 text-primary'],
      active: ['Playing now', 'bg-free/15 text-free'],
      paused: ['Paused', 'bg-warning/15 text-warning'],
      completed: ['Finished', 'bg-raised text-muted-foreground'],
      ended: ['Finished', 'bg-raised text-muted-foreground'],
      cancelled: ['Cancelled', 'bg-raised text-muted-foreground'],
      pending_payment: ['Awaiting payment', 'bg-accent/15 text-accent'],
      pending_approval: ['Waiting for staff', 'bg-accent/15 text-accent'],
      payment_confirmed: ['Paid, in the queue', 'bg-primary/15 text-primary'],
      expired: ['Expired', 'bg-raised text-muted-foreground'],
      pending: ['Received', 'bg-primary/15 text-primary'],
      preparing: ['Preparing', 'bg-primary/15 text-primary'],
      ready: ['Ready', 'bg-free/15 text-free'],
      served: ['Served', 'bg-raised text-muted-foreground'],
      paid: ['Paid', 'bg-free/15 text-free'],
    };
    const hit = map[status];
    return hit ? { text: hit[0], tone: hit[1] } : { text: status.replace(/_/g, ' '), tone: 'bg-raised text-muted-foreground' };
  };

  const activityLabel = (b: any) =>
    b.activityName ||
    b.activityId?.name ||
    (typeof b.activityId === 'string' ? b.activityId.replace(/-/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()) : null) ||
    'Booking';
  const fmt = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex justify-between gap-6 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{children}</dd>
    </div>
  );

  const liveSession = type === 'session' && ['active', 'paused', 'scheduled'].includes(booking?.status);
  const st = booking ? statusInfo(booking.status || booking.paymentStatus || 'pending') : null;

  return (
    <div className="min-h-screen gradient-mesh">
      <div className={cn('mx-auto max-w-lg px-5 pt-4 lg:pt-10', TAB_BAR_SPACE)}>
        <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => navigate('/my-bookings')}>
          <ArrowLeft />
          Bookings
        </Button>
        <h1 className="mt-2 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">Find a booking</h1>
        <p className="mt-1 text-muted-foreground">Enter the booking or order ID from your confirmation.</p>

        <form onSubmit={handleSubmit} className="mt-6 flex gap-2">
          <label htmlFor="booking-id" className="sr-only">Booking or order ID</label>
          <div className="flex h-12 flex-1 items-center gap-2 rounded-xl border border-input bg-card px-3.5 focus-within:ring-2 focus-within:ring-ring">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              id="booking-id"
              placeholder="e.g. 3f2a9c1e-…"
              value={inputId}
              onChange={(e) => setInputId(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent font-mono text-sm text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <Button type="submit" size="lg" className="h-12" disabled={loading}>
            {loading ? <Loader className="animate-spin" /> : 'Find'}
          </Button>
        </form>

        {booking && st && (
          <motion.article
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 rounded-3xl border border-border bg-card p-6 shadow-soft"
            aria-label="Booking details"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{type === 'order' ? 'Food order' : type === 'reservation' ? 'Booking' : 'Session'}</p>
                <h2 className="mt-0.5 font-display text-xl font-bold text-foreground">{type === 'order' ? 'Food and drinks' : activityLabel(booking)}</h2>
              </div>
              <span className={cn('chip shrink-0', st.tone)}>{st.text}</span>
            </div>

            <dl className="tabular mt-5 border-t border-border pt-4">
              {booking.unitName && <Row label="Station">{booking.unitName}</Row>}
              {type !== 'order' && booking.startTime && (
                <Row label={booking.status === 'scheduled' ? 'Held until' : 'Started'}>{fmt(booking.checkInBy || booking.startTime)}</Row>
              )}
              {type !== 'order' && booking.endTime && booking.status !== 'scheduled' && <Row label="Ends">{fmt(booking.endTime)}</Row>}
              {(booking.durationMinutes || booking.duration) && type !== 'order' && (
                <Row label="Duration">{formatDuration(booking.durationMinutes || booking.duration)}</Row>
              )}
              <Row label="Name">{booking.customerName}</Row>
              <Row label="Phone">+91 {booking.customerPhone}</Row>
            </dl>

            {type === 'order' && booking.items && (
              <ul className="mt-4 space-y-2 border-t border-border pt-4">
                {booking.items.map((item: any, index: number) => (
                  <li key={index} className="tabular flex items-center gap-3 text-sm">
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-raised px-1.5 text-xs font-bold text-foreground">{item.quantity}</span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{item.name || item.menuItem?.name || `Item ${index + 1}`}</span>
                    <span className="text-foreground">{formatCurrency((item.price || 0) * (item.quantity || 1))}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="tabular mt-4 flex items-baseline justify-between border-t border-border pt-4">
              <span className="font-semibold text-foreground">Total</span>
              <span className="font-display text-xl font-bold text-foreground">
                {formatCurrency(booking.amount || booking.totalAmount || booking.baseAmount || 0)}
              </span>
            </div>

            {type === 'reservation' && booking.status === 'pending_approval' && (
              <p className="mt-4 rounded-xl bg-accent/10 p-3 text-sm text-foreground">
                Staff will confirm your booking and start your time. Pay at the counter.
              </p>
            )}

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              {liveSession && (
                <Button
                  size="lg"
                  className="flex-1"
                  onClick={() => {
                    sessionStorage.setItem('currentSession', JSON.stringify(booking));
                    navigate('/session', { state: { session: booking } });
                  }}
                >
                  {booking.status === 'scheduled' ? 'Open and check in' : 'Open session'}
                </Button>
              )}
              {type === 'session' && !liveSession && (
                <Button size="lg" variant="outline" className="flex-1" onClick={() => navigate('/receipt', { state: { session: booking } })}>
                  View receipt
                </Button>
              )}
              {type === 'order' && (
                <Button size="lg" variant="outline" className="flex-1" onClick={() => navigate('/order-confirmation', { state: { order: booking } })}>
                  Track order
                </Button>
              )}
            </div>
          </motion.article>
        )}

        {!booking && !loading && bookingId && (
          <div className="mt-6 rounded-3xl border border-dashed border-border px-6 py-10 text-center">
            <p className="font-semibold text-foreground">No booking found with that ID</p>
            <p className="mt-1 text-sm text-muted-foreground">Check the ID, or sign in to see everything booked with your phone.</p>
            <Button variant="outline" className="mt-5" onClick={() => navigate('/login', { state: { from: '/my-bookings' } })}>Sign in</Button>
          </div>
        )}
      </div>
    </div>
  );
}
