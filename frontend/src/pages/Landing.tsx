import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight, UtensilsCrossed, Info } from 'lucide-react';
import { ActivityArt, artKindFor } from '@/components/ActivityArt';
import { ThemeToggle } from '@/components/ThemeToggle';
import { TAB_BAR_SPACE, AccountButton } from '@/components/CustomerNav';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/Logo';
import { activitiesAPI, sessionsAPI } from '@/lib/api';
import { ActivityType, QRContext } from '@/lib/types';
import { getQRContext } from '@/lib/qr-context';
import { formatCurrency, formatDuration } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { ACTIVITIES, calculateActivityPrice, isPeakHour } from '@/lib/constants';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useBookingHistory } from '@/hooks/useBookingHistory';
import { ChallengeForm, ChallengeFormData } from '@/components/ChallengeForm';
import { useVenue, venueName } from "@/hooks/useVenue";
import { VenueChip } from "@/components/VenueGate";
import { ContactButtons, OpenNow } from "@/components/venue/VenueBits";

export default function Landing() {
  const venue = useVenue();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { history } = useBookingHistory();
  const [qrContext, setQrContext] = useState<QRContext>({});
  // Real data only. The built-in sample list is a local-development fallback, never shown in production.
  const [activities, setActivities] = useState<any[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [challengeDialogOpen, setChallengeDialogOpen] = useState(false);
  const [challengeLoading, setChallengeLoading] = useState(false);

  const { on, joinRoom, isConnected, emit } = useWebSocket({ namespace: 'customer' });

  useEffect(() => {
    if (isConnected && emit) {
      emit('visitor_connected', {
        qrContext,
        timestamp: new Date().toISOString(),
      });
    }
  }, [isConnected, emit, qrContext]);

  useEffect(() => {
    const context = getQRContext();
    setQrContext(context);
    loadActivities();
  }, [searchParams]);

  useEffect(() => {
    if (!isConnected) return;

    activities.forEach(activity => {
      if (activity.id) {
        joinRoom(`activity:${activity.id}`);
      }
    });

    const cleanupAvailability = on('availability_changed', (data: { activity_id: string; status: string }) => {
      setActivities(prev => prev.map(activity => {
        if (activity.id === data.activity_id || activity._id === data.activity_id) {
          return {
            ...activity,
            units: activity.units?.map((unit: any) => ({
              ...unit,
              status: data.status === 'occupied' ? 'occupied' : 'available',
            })),
          };
        }
        return activity;
      }));
    });

    const cleanupBooking = on('booking_status_update', (data: any) => {
      toast({
        title: data.status === 'confirmed' ? 'Booking Confirmed!' :
          data.status === 'cancelled' ? 'Booking Cancelled' : 'Booking Updated',
        description: data.message || 'Your booking status has been updated.',
        variant: data.status === 'cancelled' ? 'destructive' : 'default',
      });
    });

    const cleanupOrder = on('order_status_update', (data: any) => {
      toast({
        title: data.status === 'preparing' ? 'Order Being Prepared!' :
          data.status === 'ready' ? 'Order Ready!' :
            data.status === 'served' ? 'Order Served!' :
              data.status === 'cancelled' ? 'Order Cancelled' : 'Order Updated',
        description: data.message || 'Your order status has been updated.',
        variant: data.status === 'cancelled' ? 'destructive' : 'default',
      });
    });

    const cleanupSession = on('session_status_update', (data: any) => {
      toast({
        title: data.status === 'active' ? 'Session Started!' :
          data.status === 'ended' ? 'Session Ended' : 'Session Updated',
        description: data.message || 'Your session status has been updated.',
        variant: data.status === 'ended' ? 'destructive' : 'default',
      });
    });

    const cleanupSessionStarted = on('session_started', async (data: any) => {
      if (data.session_id) {
        try {
          const { sessionsAPI } = await import('../lib/api');
          const sessionData = await sessionsAPI.getById(data.session_id);
          sessionStorage.setItem('currentSession', JSON.stringify(sessionData));
          navigate('/session', { state: { session: sessionData } });
          toast({
            title: 'Session Started!',
            description: 'Your session has started. Redirecting to timer...',
            variant: 'default',
          });
        } catch (error) {
          console.error('Error loading session:', error);
        }
      }
    });

    return () => {
      cleanupAvailability();
      cleanupBooking();
      cleanupOrder();
      cleanupSession();
      cleanupSessionStarted();
    };
  }, [isConnected, activities, on, joinRoom, toast, navigate]);

  const loadActivities = async () => {
    try {
      setLoading(true);
      const data = await activitiesAPI.getAll(true);
      setActivities(Array.isArray(data) ? data : []);
      setLoadError(false);
    } catch (error: any) {
      console.error('Failed to load activities:', error);
      if (import.meta.env.DEV) {
        setActivities(ACTIVITIES.filter(a => a.enabled));
      } else {
        setActivities([]);
        setLoadError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectActivity = (activityId: string) => {
    navigate(`/book?activity=${activityId}`, {
      state: { qrContext },
    });
  };

  const handleChallengeSubmit = async (data: ChallengeFormData) => {
    try {
      setChallengeLoading(true);

      // Get first player's phone from QR context or use a default
      const firstPlayerPhone = data.players[0]?.phone || '';

      // Create challenge session
      const session = await sessionsAPI.createChallenge({
        players: data.players,
        activityId: data.activityId,
        activityType: data.activityType,
        duration: data.duration,
        qrContext,
        customerName: data.players[0].name,
        customerPhone: firstPlayerPhone || '0000000000',
      });

      toast({
        title: 'Challenge Started!',
        description: 'Your challenge session has been created. Let the games begin!',
      });

      // Navigate to session timer
      sessionStorage.setItem('currentSession', JSON.stringify(session));
      setChallengeDialogOpen(false);
      navigate('/session', { state: { session } });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to start challenge session',
        variant: 'destructive',
      });
    } finally {
      setChallengeLoading(false);
    }
  };

  const peak = isPeakHour();
  // A QR scan in the venue carries branch/zone/table; a website visitor has none.
  const inVenue = Boolean(qrContext.tableId || qrContext.zoneId || qrContext.branchId);
  const allUnits = activities.flatMap((a) => a.units || []);
  const totalFree = allUnits.filter((u: any) => u.status === 'available').length;

  return (
    <div className="min-h-screen gradient-mesh">
      <div className={cn('container mx-auto max-w-lg px-5 pt-5 md:max-w-5xl md:pt-8 lg:max-w-6xl lg:px-8 lg:pt-14', TAB_BAR_SPACE)}>
        {/* Top bar */}
        <div className="flex items-center justify-between lg:hidden">
          <Logo size="sm" />
          <div className="flex items-center gap-1">
            <ThemeToggle inline className="text-muted-foreground" />
            <AccountButton />
          </div>
        </div>

        {/* Hero */}
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="mt-7 md:mt-10 lg:mt-0 lg:flex lg:items-end lg:justify-between lg:gap-10"
        >
          <div>
          <VenueChip className="mb-4 lg:hidden" />
          <h1 className="max-w-[14ch] font-display text-[1.95rem] font-bold leading-[1.08] tracking-[-0.035em] text-foreground md:text-5xl lg:max-w-none lg:text-[3.5rem]">
            What are we playing?
          </h1>
          {venue && (
            <p className="mt-3 text-[15px] text-muted-foreground [overflow-wrap:anywhere]">
              At <span className="font-medium text-foreground">{venue.name}</span>
              {venue.address ? `, ${venue.address}` : ""}
            </p>
          )}
          {venue && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <OpenNow hours={venue.hours} timezone={venue.timezone} />
              {!inVenue && <ContactButtons venue={venue} iconOnly className="gap-1.5" />}
              <Link
                to="/venue"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                Photos, games and hours
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
          </div>
          <div className="lg:max-w-sm lg:pb-1.5">

          {!loading && allUnits.length > 0 && (
            <p className="tabular mt-4 flex items-center gap-2.5 text-[15px] text-foreground">
              <span className={cn('dot', totalFree > 0 ? 'dot-free live' : 'dot-busy')} aria-hidden />
              {totalFree > 0
                ? `${totalFree} ${totalFree === 1 ? 'station' : 'stations'} free right now`
                : "Everything's in use. Join a queue and we'll call you."}
            </p>
          )}

          {!inVenue && (
            <p className="mt-3 flex max-w-md items-start gap-2 text-sm leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              Booking from outside {venueName(venue)}? We hold your station after you pay, and your time starts when you check in.
            </p>
          )}
          </div>
        </motion.header>

        {/* Activities */}
        <section aria-label="Activities" className="mt-7 lg:mt-10">
          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="overflow-hidden rounded-3xl border border-border bg-card">
                  <div className="aspect-[16/9] animate-pulse bg-raised" />
                  <div className="h-14" />
                </div>
              ))}
            </div>
          ) : activities.length > 0 ? (
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {activities.map((activity, index) => {
                const units: any[] = activity.units || [];
                const free = units.filter((u: any) => u.status === 'available').length;
                const total = units.length;
                const full = total > 0 && free === 0;
                const samplePrice = activity.fromPrice ?? calculateActivityPrice(activity, activity.minimumDuration, peak);

                return (
                  <motion.li
                    key={activity.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.08 + index * 0.06, ease: 'easeOut' }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectActivity(activity.id)}
                      className="group block w-full overflow-hidden rounded-3xl border border-border bg-card text-left shadow-soft transition-[border-color,transform] duration-200 hover:border-primary/40 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      <div className="relative aspect-[16/9] overflow-hidden">
                        <ActivityArt
                          kind={artKindFor(activity.type, activity.name)}
                          className="transition-transform duration-500 group-hover:scale-[1.03]"
                        />

                        <span className="chip absolute left-3 top-3 bg-black/45 text-white backdrop-blur-md">
                          <span className={cn('dot', full ? 'dot-busy' : 'dot-free')} aria-hidden />
                          <span className="tabular">{full ? 'Full' : `${free} free`}</span>
                        </span>
                        {activity.offerNow?.kind === 'happy_hour' ? (
                          <span className="chip absolute right-3 top-3 bg-free/90 text-black">{activity.offerNow.percent}% off now</span>
                        ) : peak && activity.peakMultiplier ? (
                          <span className="chip absolute right-3 top-3 bg-accent/90 text-accent-foreground">Peak hours</span>
                        ) : null}

                        <div className="absolute inset-x-0 bottom-0 p-4">
                          <h2 className="font-display text-[1.2rem] font-bold leading-tight text-white">{activity.name}</h2>
                          {activity.description && (
                            <p className="mt-0.5 line-clamp-1 text-sm text-white/70">{activity.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 px-4 py-3.5">
                        {/* One segment per station */}
                        <div className="flex min-w-0 flex-1 items-center gap-1" aria-label={`${free} of ${total} stations free`}>
                          {units.slice(0, 10).map((u: any, i: number) => (
                            <span
                              key={u.id || i}
                              className={cn(
                                'h-1.5 max-w-[2rem] flex-1 rounded-full',
                                u.status === 'available' ? 'bg-free' : u.status === 'maintenance' ? 'bg-muted-foreground/30' : 'bg-busy/70',
                              )}
                            />
                          ))}
                        </div>
                        <span className="tabular shrink-0 text-sm text-muted-foreground">
                          {full ? 'Join the queue' : `${formatDuration(activity.minimumDuration)} from`}{' '}
                          {!full && <span className="font-semibold text-foreground">{formatCurrency(samplePrice)}</span>}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  </motion.li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-3xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
              {loadError ? (
                <>
                  <p className="font-semibold text-foreground">We couldn't load what's available.</p>
                  <p className="mt-1 text-sm text-muted-foreground">Check your connection, or ask at the counter.</p>
                  <button type="button" onClick={loadActivities} className="mt-4 text-sm font-semibold text-primary underline-offset-4 hover:underline">
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <p className="font-semibold text-foreground">Nothing is open for booking right now.</p>
                  <p className="mt-1 text-sm text-muted-foreground">Ask at the counter and we'll get you playing.</p>
                </>
              )}
            </div>
          )}
        </section>

        {/* Food, only in the venue: orders go to a table or station */}
        {inVenue && (
          <section className="mt-6 lg:mt-8 lg:max-w-md">
            <button
              type="button"
              onClick={() => navigate('/menu', { state: { qrContext } })}
              className="group flex w-full items-center gap-4 rounded-3xl border border-border bg-card px-4 py-4 text-left shadow-soft transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <UtensilsCrossed className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="block font-display text-base font-bold text-foreground">Hungry?</span>
                <span className="block text-sm text-muted-foreground">
                  Order food and drinks{qrContext.tableId ? ` to table ${qrContext.tableId}` : ' to your station'}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          </section>
        )}
      </div>

      <ChallengeForm
        open={challengeDialogOpen}
        onOpenChange={setChallengeDialogOpen}
        onSubmit={handleChallengeSubmit}
        loading={challengeLoading}
      />
    </div>
  );
}
