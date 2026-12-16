import { useState, useEffect } from 'react';
import { useCustomer } from '@/lib/customerAuth';
import { AccountBookings } from '@/components/AccountBookings';
import { Riffle } from '@lucasmarkes/hairline/react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Clock, Receipt, Calendar, CheckCircle, XCircle, Trash2, ChefHat, Package, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Logo } from '@/components/Logo';
import { sessionsAPI, ordersAPI, reservationsAPI } from '@/lib/api';
import { formatCurrency, formatDuration } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useBookingHistory, BookingHistoryItem } from '@/hooks/useBookingHistory';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useConfirmation } from '@/components/ui/confirmation-dialog';

export default function MyBookings() {
  const customer = useCustomer();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const { history, clearHistory, updateBooking } = useBookingHistory();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { on, isConnected, emit, joinRoom } = useWebSocket({ namespace: 'customer' });

  useEffect(() => {
    loadBookings();
  }, [history]);

  useEffect(() => {
    if (!isConnected) return;

    if (history.length > 0 && history[0].customerPhone) {
      const normalizedPhone = history[0].customerPhone.replace(/\D/g, '');
      emit('register_customer', { phone: normalizedPhone });
    }

    history.forEach(booking => {
      if (booking.type === 'order' && booking.orderId) {
        joinRoom(`order:${booking.orderId}`);
      } else if (booking.type === 'reservation' && booking.id) {
        joinRoom(`reservation:${booking.id}`);
      } else if (booking.sessionId) {
        joinRoom(`session:${booking.sessionId}`);
      }
    });

    const cleanupOrder = on('order_status_update', (data: any) => {
      const booking = history.find(h => h.orderId === data.orderId || h.id === data.orderId);
      if (booking) {
        updateBooking(booking.id, { status: data.status });
        loadBookings();
        toast({
          title: data.status === 'preparing' ? 'Order Being Prepared!' :
            data.status === 'ready' ? 'Order Ready!' :
              data.status === 'served' ? 'Order Served!' :
                data.status === 'cancelled' ? 'Order Cancelled' : 'Order Updated',
          description: data.message || 'Your order status has been updated.',
          variant: data.status === 'cancelled' ? 'destructive' : 'default',
        });
      }
    });

    const cleanupBookingApproved = on('booking_approved', async (data: any) => {
      const booking = history.find(h =>
        h.id === data.reservationId ||
        h.reservationId === data.reservationId
      );
      if (booking) {
        updateBooking(booking.id, {
          status: 'payment_confirmed',
          ...(data.sessionId && { sessionId: data.sessionId })
        });

        if (data.sessionId) {
          try {
            const { sessionsAPI } = await import('../lib/api');
            const sessionData = await sessionsAPI.getById(data.sessionId);
            sessionStorage.setItem('currentSession', JSON.stringify(sessionData));
          } catch (error) {
            console.error('Error loading session for localStorage:', error);
          }
        }

        loadBookings();
        toast({
          title: 'Booking Approved!',
          description: data.message || 'Your booking has been approved and session has started.',
          variant: 'default',
        });
      }
    });

    const cleanupBooking = on('booking_status_update', async (data: any) => {
      const booking = history.find(h =>
        h.id === data.reservationId ||
        h.sessionId === data.sessionId ||
        h.reservationId === data.reservationId ||
        (data.reservationId && h.id === data.reservationId)
      );
      if (booking) {
        updateBooking(booking.id, {
          status: data.status === 'confirmed' ? 'payment_confirmed' : data.status,
          ...(data.sessionId && { sessionId: data.sessionId })
        });

        if (data.sessionId && (data.status === 'confirmed' || data.status === 'payment_confirmed' || data.status === 'active')) {
          try {
            const { sessionsAPI } = await import('../lib/api');
            const sessionData = await sessionsAPI.getById(data.sessionId);
            sessionStorage.setItem('currentSession', JSON.stringify(sessionData));
          } catch (error) {
            console.error('Error loading session for localStorage:', error);
          }
        }

        loadBookings();
        toast({
          title: data.status === 'confirmed' || data.status === 'payment_confirmed' ? 'Booking Confirmed!' : 'Booking Updated',
          description: data.message || 'Your booking status has been updated.',
          variant: data.status === 'cancelled' ? 'destructive' : 'default',
        });
      }
    });

    const cleanupSession = on('session_status_update', (data: any) => {
      const booking = history.find(h => h.sessionId === data.sessionId || h.id === data.sessionId);
      if (booking) {
        updateBooking(booking.id, { status: data.status });
        loadBookings();
        toast({
          title: data.status === 'active' ? 'Session Started!' : 'Session Updated',
          description: data.message || 'Your session status has been updated.',
          variant: data.status === 'ended' ? 'destructive' : 'default',
        });
      }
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
      cleanupOrder();
      cleanupBookingApproved();
      cleanupBooking();
      cleanupSession();
      cleanupSessionStarted();
    };
  }, [isConnected, history, emit, joinRoom, on, updateBooking, toast]);

  const loadBookings = async () => {
    setLoading(true);
    try {
      const details = await Promise.all(
        history.map(async (item: BookingHistoryItem) => {
          try {
            // A paid booking (reservation) becomes a session: follow it, finding it from the booking if needed.
            let sessionId = item.sessionId || (item.type === 'session' ? item.id : undefined);
            if (!sessionId && item.type === 'reservation') {
              const reservation = await reservationsAPI.getById(item.id).catch(() => null);
              if (reservation?.sessionId) {
                sessionId = reservation.sessionId;
                updateBooking(item.id, { sessionId });
              } else if (reservation) {
                return { ...item, details: { ...reservation, isReservation: true }, status: reservation.status };
              }
            }
            if (sessionId) {
              const session = await sessionsAPI.getById(sessionId);

              if (session.status === 'ended' || session.status === 'completed' || session.status === 'cancelled') {
                updateBooking(item.id, { status: session.status });
                if (sessionStorage.getItem('currentSession')) {
                  const storedSession = JSON.parse(sessionStorage.getItem('currentSession') || '{}');
                  if (storedSession.id === session.id) {
                    sessionStorage.removeItem('currentSession');
                  }
                }
              }

              return { ...item, sessionId, details: session, status: session.status };
            } else if (item.type === 'order' && item.orderId) {
              const order = await ordersAPI.getById(item.orderId);
              return { ...item, details: order, status: order.status };
            }
            return item;
          } catch (error: any) {
            if (error.message?.includes('not found') || error.message?.includes('404')) {
              return null;
            }
            console.error(`Error loading ${item.type} ${item.id}:`, error);
            return item;
          }
        })
      );
      setBookings(details.filter(Boolean));
    } catch (error) {
      console.error('Error loading bookings:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = (booking: any) => {
    console.log('View Details clicked for booking:', booking);

    try {
      const sessionId = booking.sessionId || (booking.type === 'session' ? booking.id : undefined);
      const orderId = booking.orderId || booking.details?.id || booking.id;

      const isOrder = booking.type === 'order' || booking.details?.items;
      // Only a real session opens the timer; a booking that hasn't become one yet opens its booking page.
      const isSession = Boolean(sessionId) && !booking.details?.isReservation;

      if (isOrder && orderId) {
        const orderData = booking.details || booking;
        console.log('Navigating to order confirmation with:', orderData);
        navigate('/order-confirmation', { state: { order: orderData } });
      } else if (isSession && sessionId) {
        const sessionData = booking.details?.id === sessionId ? booking.details : { id: sessionId };
        const isActive = ['active', 'paused', 'scheduled'].includes(sessionData.status || booking.status);

        if (isActive) {
          console.log('Navigating to session timer with:', sessionData);
          sessionStorage.setItem('currentSession', JSON.stringify(sessionData));
          navigate('/session', { state: { session: sessionData } });
        } else {
          console.log('Navigating to view booking with id:', sessionId);
          navigate(`/view-booking?id=${sessionId}`);
        }
      } else {
        const bookingId = booking.id || sessionId || orderId;
        console.log('Navigating to view booking (fallback) with id:', bookingId);
        navigate(`/view-booking?id=${bookingId}`);
      }
    } catch (error) {
      console.error('Error in handleViewDetails:', error);
      toast({
        title: 'Error',
        description: 'Unable to view booking details. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const getStatusColor = (status: string) => {
    if (status === 'active' || status === 'paid' || status === 'confirmed' || status === 'payment_confirmed' || status === 'preparing' || status === 'ready') {
      return 'text-success';
    }
    if (status === 'completed' || status === 'served') {
      return 'text-primary';
    }
    if (status === 'pending' || status === 'pending_payment' || status === 'pending_approval' || status === 'scheduled') {
      return 'text-warning';
    }
    if (status === 'offline') {
      return 'text-primary'; // Cash payment is valid
    }
    return 'text-destructive';
  };

  const getDisplayStatus = (booking: any): string => {
    // For orders, prioritize order status over payment status
    if (booking.type === 'order' && booking.details) {
      // Order statuses: pending, preparing, ready, served, cancelled
      if (booking.details.status) {
        return booking.details.status;
      }
      // Fallback to payment status only if order status not available
      if (booking.details.paymentStatus === 'offline' || booking.details.paymentStatus === 'paid') {
        return booking.details.paymentStatus === 'offline' ? 'paid' : booking.details.paymentStatus;
      }
    }

    // For reservations, check reservation status first
    if (booking.type === 'reservation') {
      if (booking.details?.status) {
        return booking.details.status;
      }
      if (booking.status) {
        return booking.status;
      }
    }

    // For sessions/reservations, use status or paymentStatus
    if (booking.details?.status) {
      return booking.details.status;
    }
    if (booking.details?.paymentStatus) {
      // Map payment status to display status
      if (booking.details.paymentStatus === 'offline') {
        return 'paid'; // Show as paid, not offline
      }
      return booking.details.paymentStatus;
    }

    // Fallback to booking status
    return booking.status || 'pending';
  };

  const formatStatus = (status: string): string => {
    // Map status to user-friendly display
    const statusMap: Record<string, string> = {
      'pending': 'Pending Payment',
      'pending_payment': 'Pending Payment',
      'pending_approval': 'Pending Approval',
      'payment_confirmed': 'Payment Confirmed',
      'paid': 'Paid',
      'offline': 'Cash Payment',
      'active': 'Active',
      'confirmed': 'Confirmed',
      'preparing': 'Preparing',
      'ready': 'Ready',
      'served': 'Served',
      'completed': 'Completed',
      'cancelled': 'Cancelled',
      'ended': 'Ended',
      'scheduled': 'Scheduled',
    };
    return statusMap[status] || status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  if (loading) {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center">
        <div className="text-muted-foreground">Loading your bookings...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="container max-w-lg mx-auto px-5 pt-6 pb-[calc(9rem+env(safe-area-inset-bottom))] md:max-w-3xl lg:pt-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Header */}
          <header className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">Bookings</h1>
              <p className="mt-1 text-sm text-muted-foreground">Saved on this phone. Booked on another device? Look it up by booking ID.</p>
            </div>
            {history.length > 0 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Clear booking history"
                className="-mr-2 shrink-0 text-muted-foreground"
                onClick={() => {
                  confirm({
                    title: "Clear history?",
                    description: "This removes the list from this phone. Your bookings themselves aren't cancelled.",
                    variant: "destructive",
                    confirmText: "Clear",
                    cancelText: "Cancel",
                    onConfirm: () => {
                      clearHistory();
                      setBookings([]);
                      toast({ title: 'History cleared' });
                    },
                  });
                }}
              >
                <Trash2 className="h-5 w-5" />
              </Button>
            )}
          </header>

          <Button variant="outline" className="w-full justify-start rounded-2xl" size="lg" onClick={() => navigate('/view-booking')}>
            <Search />
            Find a booking by ID
          </Button>

          {customer ? (
            <AccountBookings customer={customer} />
          ) : (
          <>
          <div className="flex items-center gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-foreground">See bookings from every device</p>
              <p className="text-sm text-muted-foreground">Sign in with your email. We send you a code, no password.</p>
            </div>
            <Button size="sm" onClick={() => navigate('/login', { state: { from: '/my-bookings' } })}>Sign in</Button>
          </div>
          {/* Bookings List */}
          {bookings.length > 0 ? (
            <div className="space-y-4">
              {bookings.map((booking, index) => (
                <motion.div
                  key={booking.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                >
                  <Card className="glass cursor-pointer hover:border-primary/50 transition-colors" onClick={() => handleViewDetails(booking)}>
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <CardTitle className="text-lg mb-1 flex items-center gap-2">
                            {booking.type === 'order' ? (
                              <>
                                {getDisplayStatus(booking) === 'preparing' && <ChefHat className="w-4 h-4" />}
                                {getDisplayStatus(booking) === 'ready' && <Package className="w-4 h-4" />}
                                {getDisplayStatus(booking) === 'served' && <CheckCircle className="w-4 h-4" />}
                                {!['preparing', 'ready', 'served'].includes(getDisplayStatus(booking)) && '🍽️'}
                                Food order
                              </>
                            ) : (
                              <span className="[overflow-wrap:anywhere]">{booking.activityName || booking.name || 'Station booking'}</span>
                            )}
                          </CardTitle>
                          <CardDescription className="[overflow-wrap:anywhere]">
                            {booking.type === 'order'
                              ? `${booking.details?.items?.length || 0} ${(booking.details?.items?.length || 0) === 1 ? 'item' : 'items'}`
                              : 'Station booking'}
                            {booking.venueName ? ` at ${booking.venueName}` : ''}
                          </CardDescription>
                        </div>
                        <div className={`flex items-center gap-2 ${getStatusColor(getDisplayStatus(booking))}`}>
                          {getDisplayStatus(booking) === 'active' || getDisplayStatus(booking) === 'paid' || getDisplayStatus(booking) === 'confirmed' || getDisplayStatus(booking) === 'preparing' || getDisplayStatus(booking) === 'ready' ? (
                            <CheckCircle className="w-4 h-4" />
                          ) : getDisplayStatus(booking) === 'cancelled' || getDisplayStatus(booking) === 'ended' ? (
                            <XCircle className="w-4 h-4" />
                          ) : (
                            <Clock className="w-4 h-4" />
                          )}
                          <span className="text-sm font-medium capitalize">
                            {formatStatus(getDisplayStatus(booking))}
                          </span>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                        <div>
                          <p className="text-muted-foreground">Amount</p>
                          <p className="font-medium text-lg text-primary">
                            {formatCurrency(booking.amount || booking.details?.amount || booking.details?.totalAmount || 0)}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Date</p>
                          <p className="font-medium">
                            {new Date(booking.createdAt).toLocaleDateString('en-IN')}
                          </p>
                        </div>
                        {booking.type === 'session' && booking.details?.durationMinutes && (
                          <div>
                            <p className="text-muted-foreground">Duration</p>
                            <p className="font-medium">
                              {formatDuration(booking.details.durationMinutes)}
                            </p>
                          </div>
                        )}
                        <div>
                          <p className="text-muted-foreground">ID</p>
                          <p className="font-mono text-xs break-all">
                            {booking.sessionId || booking.orderId || booking.id}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2 mt-4">
                        {(booking.type === 'session' || (booking.type === 'reservation' && booking.sessionId)) && (
                          <Button
                            variant={['ended', 'completed', 'cancelled', 'expired'].includes(getDisplayStatus(booking)) ? "outline" : "glow"}
                            className="flex-1"
                            disabled={['ended', 'completed', 'cancelled', 'expired'].includes(getDisplayStatus(booking))}
                            onClick={(e) => {
                              e.stopPropagation();
                              // Always open the session itself, never the booking it came from (different id).
                              const sessionId = booking.sessionId || (booking.type === 'session' ? booking.id : undefined);
                              if (!sessionId) return;
                              sessionsAPI
                                .getById(sessionId)
                                .then((fresh) => {
                                  sessionStorage.setItem('currentSession', JSON.stringify(fresh));
                                  navigate('/session', { state: { session: fresh } });
                                })
                                .catch((err) =>
                                  toast({
                                    title: "Couldn't open your session",
                                    description: err?.message || 'Check your connection and try again.',
                                    variant: 'destructive',
                                  })
                                );
                            }}
                          >
                            {['ended', 'completed', 'cancelled', 'expired'].includes(getDisplayStatus(booking)) ? "Session Ended" : "Go to Session"}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          className={(booking.type === 'session' || (booking.type === 'reservation' && booking.sessionId)) ? "flex-1" : "w-full"}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewDetails(booking);
                          }}
                        >
                          View Details
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-border bg-card px-6 pb-12 pt-6 text-center">
              {/* A quiet moment: a tray of cards that stands up under your finger */}
              <Riffle className="mx-auto aspect-[5/4] w-full max-w-[16rem]" intensity={0.5} label="A tray of cards, waiting for your first booking" />
              <p className="mt-2 font-display text-lg text-foreground">No bookings on this phone yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
                Book a station and it will show up here, with your timer and receipt.
              </p>
              <Button className="mt-6 rounded-2xl" onClick={() => navigate('/')}>
                See what's free
              </Button>
            </div>
          )}
          </>
          )}
        </motion.div>
      </div>
      <ConfirmationDialog />
    </div>
  );
}

