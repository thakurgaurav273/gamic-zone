import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Minus, Plus, Info, Users, Check, ChevronDown } from 'lucide-react';
import { SetupAndGames } from '@/components/venue/VenueBits';
import { ActivityArt, artKindFor } from '@/components/ActivityArt';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { activitiesAPI, reservationsAPI, ApiError } from '@/lib/api';
import { ActivityType, QRContext, BookingRequest } from '@/lib/types';
import { formatCurrency, formatDuration } from '@/lib/types';
import { useQuotes } from '@/hooks/useQuotes';
import type { PlayerRate, PriceQuote } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useBookingHistory } from '@/hooks/useBookingHistory';
import { useWebSocket } from '@/hooks/useWebSocket';
import { getQRContext } from '@/lib/qr-context';
import { getCustomerProfile } from '@/lib/customerAuth';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useVenue, venueName } from "@/hooks/useVenue";
import { VenueChip } from "@/components/VenueGate";

export default function BookActivity() {
  const venue = useVenue();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { addBooking } = useBookingHistory();
  const { emit, on, joinRoom, isConnected } = useWebSocket({ namespace: 'customer' });
  
  const activityId = searchParams.get('activity') as ActivityType | null;
  const qrContext = (location.state?.qrContext || getQRContext()) as QRContext;
  const inVenue = Boolean(qrContext.tableId || qrContext.zoneId || qrContext.branchId);
  
  const [activity, setActivity] = useState<any | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [duration, setDuration] = useState(30);
  const signedIn = getCustomerProfile();
  const [customerName, setCustomerName] = useState(signedIn?.name || '');
  const [customerPhone, setCustomerPhone] = useState(signedIn?.phone || '');
  const [customerEmail, setCustomerEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [players, setPlayers] = useState(1);

  // Prices come from the API (the same function that charges the booking), for every duration on screen.
  const min = activity?.minimumDuration || 30;
  const quickDurations: number[] = activity ? Array.from(new Set([min, 60, 90, 120].filter((d) => d >= min))).slice(0, 4) : [];
  const availableUnits: any[] = activity?.units?.filter((u: any) => u.status === 'available') || [];
  const queueing = Boolean(activity) && availableUnits.length === 0;
  const chosenUnitId: string | null = selectedUnitId || availableUnits[0]?.id || null;
  const { quote, loading: pricing, error: priceError } = useQuotes(
    activity?.id ?? null, [...quickDurations, duration], players, queueing ? null : chosenUnitId,
  );

  useEffect(() => {
    if (!activityId) {
      toast({
        title: 'Invalid Activity',
        description: 'Please select an activity from the home page.',
        variant: 'destructive',
      });
      navigate('/');
      return;
    }

    loadActivity();
  }, [activityId, navigate, toast]);

  const loadActivity = async () => {
    try {
      setLoading(true);
      const data = await activitiesAPI.getById(activityId!);
      setActivity(data);
      setDuration(data.minimumDuration || 30);
    } catch (error: any) {
      toast({
        title: 'Error loading activity',
        description: error.message,
        variant: 'destructive',
      });
      navigate('/');
    } finally {
      setLoading(false);
    }
  };

  if (loading || !activity) {
    return (
      <div className="min-h-screen gradient-mesh">
        <div className="mx-auto max-w-lg">
          <div className="aspect-[16/9] animate-pulse bg-raised md:mt-6 md:rounded-3xl" />
          <div className="space-y-3 px-5 pt-6">
            <div className="h-5 w-1/3 animate-pulse rounded bg-raised" />
            <div className="h-20 animate-pulse rounded-2xl bg-raised" />
          </div>
        </div>
      </div>
    );
  }

  const current: PriceQuote | undefined = quote(duration);
  const price = current?.amount ?? null;
  const playerOptions: PlayerRate[] = activity.playerRates ?? [];
  const canDecrease = duration > activity.minimumDuration;
  const durationStep = activity.pricingType === 'per-hour' ? 30 : 15;

  const handleDurationChange = (delta: number) => {
    const newDuration = duration + delta;
    if (newDuration >= activity.minimumDuration) {
      setDuration(newDuration);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!customerName.trim() || !customerPhone.trim()) {
      toast({
        title: 'Missing Information',
        description: 'Please enter your name and phone number.',
        variant: 'destructive',
      });
      return;
    }

    if (customerPhone.replace(/\D/g, '').length < 10) {
      toast({
        title: 'Invalid Phone Number',
        description: 'Please enter a valid 10-digit phone number.',
        variant: 'destructive',
      });
      return;
    }

    let unitToBook = selectedUnitId || (availableUnits.length > 0 ? availableUnits[0].id : null);

    // Joins the waiting list: when everything is busy, or when people are already waiting for a station.
    const joinWaitingList = async () => {
      try {
        const queueResult = await reservationsAPI.joinQueue({
          activityId: activity.id,
          duration,
          players,
          customerName: customerName.trim(),
          customerPhone: customerPhone.replace(/\D/g, ''),
          customerEmail: customerEmail.trim() || undefined,
          qrContext,
          paymentStatus: 'offline',
        });

        toast({
          title: 'Joined Waiting Queue',
          description: `You are #${queueResult.queuePosition} in the waiting queue. You'll be notified when a system becomes available.`,
        });

        addBooking({
          id: queueResult.reservationId,
          type: 'reservation',
          name: activity.name,
          amount: queueResult.amount ?? price ?? 0,
          customerName: customerName.trim(),
          customerPhone: customerPhone.replace(/\D/g, ''),
          status: 'waiting',
          createdAt: new Date().toISOString(),
        });

        const normalizedPhone = customerPhone.replace(/\D/g, '');
        sessionStorage.setItem('customerPhone', normalizedPhone);
        localStorage.setItem('customerPhone', normalizedPhone);
        emit('register_customer', { phone: normalizedPhone });
        joinRoom(`reservation:${queueResult.reservationId}`);

        navigate('/queue-status', {
          state: {
            reservationId: queueResult.reservationId,
            queuePosition: queueResult.queuePosition,
            activityName: queueResult.activityName,
          },
        });
        return;
      } catch (error: any) {
        toast({
          title: 'Failed to Join Queue',
          description: error.message || 'Could not join waiting queue. Please try again.',
          variant: 'destructive',
        });
        return;
      }
    };

    if (availableUnits.length === 0) {
      await joinWaitingList();
      return;
    }

    setIsSubmitting(true);

    try {
      // Create reservation (15-minute hold)
      const reservation = await reservationsAPI.create({
        activityId: activity.id,
        unitId: unitToBook,
        startTime: new Date().toISOString(),
        duration,
        players,
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, ''),
        customerEmail: customerEmail.trim() || undefined,
        qrContext,
      });

      // Track booking in history
      addBooking({
        id: reservation.id,
        type: 'reservation',
        name: activity.name,
        amount: reservation.amount,
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, ''),
        status: 'pending_payment',
        createdAt: new Date().toISOString(),
      });

      const normalizedPhone = customerPhone.replace(/\D/g, '');
      sessionStorage.setItem('customerPhone', normalizedPhone);
      localStorage.setItem('customerPhone', normalizedPhone);
      emit('register_customer', { phone: normalizedPhone });
      joinRoom(`reservation:${reservation.id}`);

      // Emit booking event to admin
      emit('booking_created', {
        reservationId: reservation.id,
        activityId: activity.id,
        activityName: activity.name,
        customerName: customerName.trim(),
        customerPhone: normalizedPhone,
        amount: reservation.amount,
        duration,
        qrContext,
        timestamp: new Date().toISOString(),
      });

      // Navigate to payment page
      navigate('/payment', {
        state: {
          reservationId: reservation.id,
          // What the server charged, not what this screen last showed.
          amount: reservation.amount,
          activity,
          bookingRequest: {
            activityId: activity.id,
            unitId: unitToBook,
            duration,
            customerName: customerName.trim(),
            customerPhone: customerPhone.replace(/\D/g, ''),
            qrContext,
          },
        },
      });
    } catch (error: any) {
      if (error instanceof ApiError && error.code === 'queue_waiting') {
        // Someone was here first: queue up behind them instead of failing.
        toast({ title: 'People are waiting for this', description: "We've added you to the line. You're next after them." });
        await joinWaitingList();
        return;
      }
      toast({
        title: 'Booking Failed',
        description: error.message || 'Could not create booking. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const allUnits: any[] = activity.units || [];
  const rateSuffix = activity.pricingType === 'per-hour' ? '/hr' : activity.pricingType === 'per-minute' ? '/min' : '/session';
  const chosenUnit = allUnits.find((u: any) => u.id === chosenUnitId);
  const rateNow = playerOptions.find((o) => o.players === players)?.rate ?? activity.baseRate;
  const money = (n: number | null | undefined) => (n === null || n === undefined ? '…' : formatCurrency(n));
  const sectionTitle = 'font-display text-[15px] font-bold text-foreground';
  const shortDuration = (m: number) => (m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} hr` : `${(m / 60).toFixed(1).replace('.0', '')} hr`);

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-lg pb-36 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10 lg:px-8 lg:pb-16 lg:pt-8">
        <div className="min-w-0">
        {/* Key art header */}
        <header className="relative">
          <div className="relative aspect-[16/9] overflow-hidden md:mt-6 md:rounded-3xl lg:mt-0 lg:aspect-[21/9]">
            <ActivityArt kind={artKindFor(activity.type, activity.name)} />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Back to all activities"
              className="absolute left-3 top-3 rounded-lg bg-black/40 text-white backdrop-blur-md hover:bg-black/60 hover:text-white"
              onClick={() => navigate('/')}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="absolute inset-x-0 bottom-0 px-5 pb-4">
              <span className="chip mb-2 bg-black/45 text-white backdrop-blur-md">
                <span className={queueing ? 'dot dot-busy' : 'dot dot-free'} aria-hidden />
                <span className="tabular">
                  {queueing ? 'All in use' : `${availableUnits.length} of ${allUnits.length || availableUnits.length} free`}
                </span>
              </span>
              <h1 className="font-display text-[1.6rem] font-bold leading-tight tracking-[-0.03em] text-white">
                {activity.name}
              </h1>
              {activity.description && <p className="text-sm text-white/70">{activity.description}</p>}
            </div>
          </div>
        </header>

        {((activity.features?.length ?? 0) > 0 || (activity.games?.length ?? 0) > 0) && (
          <details className="group mx-5 mt-5 rounded-2xl border border-border bg-card px-4 py-3 lg:mx-0 lg:mt-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
              <span>
                {(activity.features?.length ?? 0) > 0 ? 'The setup' : ''}
                {(activity.features?.length ?? 0) > 0 && (activity.games?.length ?? 0) > 0 ? ' and ' : ''}
                {(activity.games?.length ?? 0) > 0 ? `${activity.games.length} games` : ''}
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <SetupAndGames features={activity.features ?? []} games={activity.games ?? []} className="mt-3" />
          </details>
        )}

        <form id="booking-form" onSubmit={handleSubmit} className="space-y-8 px-5 pt-6 lg:px-0 lg:pt-8">
          {/* Players: only when the venue prices by player count */}
          {playerOptions.length > 0 && (
            <section aria-labelledby="players-heading">
              <h2 id="players-heading" className={cn(sectionTitle, 'mb-3')}>How many players?</h2>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="players-heading">
                {playerOptions.map((o) => {
                  const active = players === o.players;
                  return (
                    <button
                      key={o.players}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={`${o.players} ${o.players === 1 ? 'player' : 'players'}, ${formatCurrency(o.rate)}${rateSuffix}`}
                      onClick={() => setPlayers(o.players)}
                      className={cn(
                        'min-w-[5.5rem] rounded-2xl border px-3 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40',
                      )}
                    >
                      <span className="flex items-center justify-center gap-1.5 text-sm font-bold">
                        <Users className="h-3.5 w-3.5" aria-hidden />
                        {o.players}
                      </span>
                      <span className={cn('tabular block text-xs', active ? 'opacity-80' : 'text-muted-foreground')}>
                        {formatCurrency(o.rate)}{rateSuffix}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Station */}
          {allUnits.length > 1 && !queueing && (
            <section aria-labelledby="unit-heading">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 id="unit-heading" className={sectionTitle}>Choose your station</h2>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="dot dot-free" aria-hidden />Free</span>
                  <span className="flex items-center gap-1.5"><span className="dot dot-busy" aria-hidden />In use</span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-4 xl:grid-cols-6" role="radiogroup" aria-labelledby="unit-heading">
                {allUnits.map((unit: any) => {
                  const free = unit.status === 'available';
                  const active = free && chosenUnitId === unit.id;
                  return (
                    <button
                      key={unit.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!free}
                      onClick={() => setSelectedUnitId(unit.id)}
                      className={cn(
                        'relative flex min-h-[5.5rem] flex-col justify-between rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-primary bg-primary/10'
                          : free
                            ? 'border-border bg-card hover:border-primary/40'
                            : 'cursor-not-allowed border-dashed border-border bg-transparent opacity-55',
                      )}
                    >
                      <span className={cn('dot', free ? 'dot-free' : 'dot-busy')} aria-hidden />
                      {active && (
                        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-md bg-primary text-primary-foreground">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                      <span>
                        <span className="block text-sm font-semibold leading-tight text-foreground">{unit.name}</span>
                        {(unit.label || unit.extraPerHour) && (
                          <span className="block truncate text-xs font-medium text-primary">
                            {[unit.label, unit.extraPerHour ? `+${formatCurrency(unit.extraPerHour)}/hr` : null].filter(Boolean).join(' ')}
                          </span>
                        )}
                        <span className="block text-xs text-muted-foreground">{free ? 'Free' : unit.status === 'maintenance' ? 'Unavailable' : 'In use'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Duration */}
          <section aria-labelledby="duration-heading">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="duration-heading" className={sectionTitle}>How long?</h2>
              <span className="tabular text-xs text-muted-foreground">
                {formatCurrency(rateNow)}{rateSuffix}{playerOptions.length > 0 ? ` for ${players}` : ''}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-labelledby="duration-heading">
              {quickDurations.map((d) => {
                const active = duration === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDuration(d)}
                    className={cn(
                      'rounded-2xl border px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40',
                    )}
                  >
                    <span className="tabular block text-sm font-bold">{shortDuration(d)}</span>
                    <span className={cn('tabular block text-xs', active ? 'opacity-80' : 'text-muted-foreground')}>
                      {money(quote(d)?.amount)}
                    </span>
                  </button>
                );
              })}
            </div>
            {current?.offer && (
              <p className="mt-2.5 flex items-center gap-2 rounded-xl bg-free/10 px-3 py-2 text-sm text-foreground">
                <span className="dot dot-free" aria-hidden />
                <span><span className="font-semibold">{current.offer.label}:</span> {current.offer.percent}% off this booking</span>
              </p>
            )}
            {priceError && !pricing && <p className="mt-2 text-sm text-destructive">{priceError}</p>}
            <div className="mt-2.5 flex items-center justify-between rounded-2xl border border-border bg-card px-2 py-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Shorter by ${durationStep} minutes`}
                onClick={() => handleDurationChange(-durationStep)}
                disabled={!canDecrease}
              >
                <Minus />
              </Button>
              <span className="text-sm text-muted-foreground" aria-live="polite">
                Custom: <span className="tabular font-semibold text-foreground">{formatDuration(duration)}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Longer by ${durationStep} minutes`}
                onClick={() => handleDurationChange(durationStep)}
              >
                <Plus />
              </Button>
            </div>
          </section>

          {/* Details */}
          <section aria-labelledby="details-heading" className="space-y-4">
            <div>
              <h2 id="details-heading" className={sectionTitle}>Your details</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {signedIn ? (
                  'Filled in from your account. Bookings with this number show up on any device.'
                ) : (
                  <>
                    No account needed.{' '}
                    <Link to="/login" state={{ from: `/book?activity=${activity.id}` }} className="font-medium text-primary underline-offset-4 hover:underline">
                      Sign in
                    </Link>{' '}
                    to see this booking on any device.
                  </>
                )}
              </p>
            </div>
            <VenueChip prefix="Booking at" />
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                autoComplete="name"
                placeholder="Your name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                className="h-12 rounded-xl bg-card"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone number</Label>
              <div className="flex h-12 items-center overflow-hidden rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
                <span className="tabular flex h-full items-center border-r border-input px-3.5 text-sm text-muted-foreground">+91</span>
                <input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10-digit number"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  required
                  className="tabular h-full flex-1 bg-transparent px-3.5 text-base text-foreground outline-none placeholder:text-muted-foreground"
                />
              </div>
            </div>
            {!signedIn?.email && (
              <div className="space-y-2">
                <Label htmlFor="email">
                  Email <span className="font-normal text-muted-foreground">(optional, for your receipt)</span>
                </Label>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="h-12 rounded-xl bg-card"
                />
              </div>
            )}
          </section>

          <div className="space-y-8 lg:hidden">
          {/* Summary */}
          <section aria-labelledby="price-heading" className="rounded-2xl border border-border bg-card p-4 text-sm">
            <h2 id="price-heading" className="sr-only">Summary</h2>
            {chosenUnit && !queueing && (
              <div className="mb-2 flex justify-between">
                <span className="text-muted-foreground">Station</span>
                <span className="font-medium text-foreground">{chosenUnit.name}{chosenUnit.label ? ` · ${chosenUnit.label}` : ''}</span>
              </div>
            )}
            <PriceLines quote={current} />
            <div className="tabular mt-3 flex justify-between border-t border-border pt-3 text-base font-bold">
              <span>Total</span>
              <span>{money(price)}</span>
            </div>
          </section>

          {!inVenue && !queueing && (
            <div className="flex gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm text-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>
                <span className="font-semibold">Your time starts as soon as you pay.</span>{' '}
                If you're not at {venueName(venue)} yet, book when you're a few minutes away.
              </p>
            </div>
          )}
          {queueing && (
            <div className="flex gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm text-foreground">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>Join the queue now and pay when a station frees up. Your place updates live.</p>
            </div>
          )}
          </div>
        </form>
        </div>

        {/* Desktop: sticky order summary with the pay button */}
        <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Booking summary">
          <div className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-soft">
            <h2 className="font-display text-lg font-bold text-foreground">Your booking</h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Activity</dt><dd className="font-medium text-foreground">{activity.name}</dd></div>
              {chosenUnit && !queueing && (
                <div className="flex justify-between"><dt className="text-muted-foreground">Station</dt><dd className="font-medium text-foreground">{chosenUnit.name}{chosenUnit.label ? ` · ${chosenUnit.label}` : ''}</dd></div>
              )}
              <div className="tabular flex justify-between"><dt className="text-muted-foreground">Duration</dt><dd className="font-medium text-foreground">{formatDuration(duration)}</dd></div>
              {playerOptions.length > 0 && (
                <div className="tabular flex justify-between"><dt className="text-muted-foreground">Players</dt><dd className="font-medium text-foreground">{players}</dd></div>
              )}
            </dl>
            <PriceLines quote={current} className="border-t border-border pt-4" />
            <div className="tabular flex items-baseline justify-between border-t border-border pt-4">
              <span className="text-sm font-semibold text-foreground">Total</span>
              <span className="font-display text-2xl font-bold text-foreground">{money(price)}</span>
            </div>
            <Button type="submit" form="booking-form" size="lg" className="h-12 w-full rounded-2xl" disabled={isSubmitting}>
              {isSubmitting ? 'Booking…' : queueing ? 'Join the queue' : 'Continue to payment'}
            </Button>
            {!inVenue && !queueing && (
              <p className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Your time starts as soon as you pay. Book when you're a few minutes from {venueName(venue)}.
              </p>
            )}
            {queueing && (
              <p className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                You'll pay when a station frees up. Your place updates live.
              </p>
            )}
          </div>
        </aside>
      </div>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/90 backdrop-blur-xl supports-[backdrop-filter]:bg-background/75 lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-4 px-5 pt-3 pb-safe">
          <div className="tabular min-w-0">
            <div className="text-xs text-muted-foreground">
              {formatDuration(duration)}{playerOptions.length > 0 ? `, ${players} ${players === 1 ? 'player' : 'players'}` : ''}{chosenUnit && !queueing ? `, ${chosenUnit.name}` : ''}
            </div>
            <div className="font-display text-xl font-bold text-foreground">{money(price)}</div>
          </div>
          <Button type="submit" form="booking-form" size="lg" className="h-12 flex-1 rounded-2xl" disabled={isSubmitting}>
            {isSubmitting ? 'Booking…' : queueing ? 'Join the queue' : 'Continue to payment'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The server's price breakdown for the chosen booking: base, station extra, peak, offer, total. */
function PriceLines({ quote, className }: { quote: PriceQuote | undefined; className?: string }) {
  if (!quote) {
    return <div className={cn('h-10 animate-pulse rounded-lg bg-raised', className)} aria-label="Working out the price" />;
  }
  return (
    <dl className={cn('space-y-2 text-sm', className)}>
      {quote.lines.map((l, i) => (
        <div key={i} className="tabular flex justify-between gap-4">
          <dt className="text-muted-foreground">{l.label}</dt>
          <dd className={cn('shrink-0', l.amount < 0 ? 'font-medium text-free' : 'text-foreground')}>
            {l.amount < 0 ? `−${formatCurrency(-l.amount)}` : formatCurrency(l.amount)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
