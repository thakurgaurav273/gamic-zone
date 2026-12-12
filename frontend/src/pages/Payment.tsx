import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CreditCard, CheckCircle, XCircle, Banknote, Lock, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getQRContext } from '@/lib/qr-context';
import { formatDuration } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { paymentsAPI, sessionsAPI, ordersAPI } from '@/lib/api';
import { formatCurrency, QRContext } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useBookingHistory } from '@/hooks/useBookingHistory';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useVenue, venueName } from "@/hooks/useVenue";

declare global {
  interface Window {
    Razorpay: any;
  }
}

interface PaymentProps {
  orderId?: string;
  amount?: number;
  customerName?: string;
  customerPhone?: string;
  qrContext?: QRContext;
  sessionId?: string;
  reservationId?: string;
}

export default function Payment(props?: PaymentProps) {
  const venue = useVenue();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { addBooking, updateBooking } = useBookingHistory();
  const { emit, on, joinRoom, isConnected } = useWebSocket({ namespace: 'customer' });

  const sessionId = props?.sessionId || location.state?.sessionId as string | undefined;
  const orderId = props?.orderId || location.state?.orderId as string | undefined;
  const reservationId = props?.reservationId || location.state?.reservationId as string | undefined;
  const amount = props?.amount || location.state?.amount as number | undefined;
  const activity = location.state?.activity as any;
  const bookingRequest = location.state?.bookingRequest as any;
  const session = location.state?.session as any;
  const isChallengeSession = location.state?.isChallengeSession as boolean | undefined;
  const challengeWinner = location.state?.winner as string | undefined;
  const customerName = props?.customerName || bookingRequest?.customerName || session?.customerName;
  const customerPhone = props?.customerPhone || bookingRequest?.customerPhone || session?.customerPhone;
  const qrContext = props?.qrContext || location.state?.qrContext as QRContext | undefined;
  const duration = bookingRequest?.duration || session?.durationMinutes || session?.duration;

  const [paymentMode, setPaymentMode] = useState<'online' | 'cash' | null>(null);
  const [selectedPaymentMode, setSelectedPaymentMode] = useState<'online' | 'cash' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'processing' | 'success' | 'failed'>('idle');

  useEffect(() => {
    const finalAmount = amount || session?.finalAmount || session?.amount;
    if ((!sessionId && !orderId && !reservationId) || !finalAmount) {
      if (!isChallengeSession) {
        toast({
          title: 'Invalid Request',
          description: 'Please start your booking from the beginning.',
          variant: 'destructive',
        });
        navigate('/');
      }
    }
  }, [sessionId, orderId, reservationId, amount, session, isChallengeSession, navigate, toast]);

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    document.body.appendChild(script);

    return () => {
      document.body.removeChild(script);
    };
  }, []);

  useEffect(() => {
    if (!isConnected || !customerPhone) return;

    const normalizedPhone = customerPhone.replace(/\D/g, '');
    if (normalizedPhone.length >= 10) {
      emit('register_customer', { phone: normalizedPhone });
    }

    if (reservationId) {
      joinRoom(`reservation:${reservationId}`);
    }
    if (orderId) {
      joinRoom(`order:${orderId}`);
    }
    if (sessionId) {
      joinRoom(`session:${sessionId}`);
    }

    const cleanupBooking = on('booking_status_update', (data: any) => {
      if ((reservationId && data.reservationId === reservationId) ||
        (sessionId && data.sessionId === sessionId)) {
        toast({
          title: data.status === 'confirmed' ? 'Booking Confirmed!' : 'Booking Updated',
          description: data.message || 'Your booking status has been updated.',
          variant: data.status === 'cancelled' ? 'destructive' : 'default',
        });
      }
    });

    const cleanupOrder = on('order_status_update', (data: any) => {
      if (orderId && data.orderId === orderId) {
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

    const cleanupSession = on('session_status_update', (data: any) => {
      if (sessionId && (data.sessionId === sessionId || data.session_id === sessionId)) {
        toast({
          title: data.status === 'active' ? 'Session Started!' : 'Session Updated',
          description: data.message || 'Your session status has been updated.',
          variant: data.status === 'ended' ? 'destructive' : 'default',
        });
      }
    });

    return () => {
      cleanupBooking();
      cleanupOrder();
      cleanupSession();
    };
  }, [isConnected, customerPhone, reservationId, orderId, sessionId, emit, joinRoom, on, toast]);

  const finalAmount = amount || session?.finalAmount || session?.amount;

  if ((!sessionId && !orderId && !reservationId) || (!finalAmount && !isChallengeSession)) {
    return null;
  }

  const paymentType = orderId ? 'order' : (reservationId ? 'reservation' : 'session');
  const entityId = orderId || reservationId || sessionId!;
  const description = isChallengeSession
    ? `Challenge Session - ${challengeWinner || 'Winner'} pays for all`
    : (orderId ? 'Food Order' : (activity?.name || 'Activity Booking'));

  const handleCashPayment = async () => {
    setPaymentMode('cash');
    setIsProcessing(true);
    setPaymentStatus('processing');

    try {
      const response = await paymentsAPI.markOffline({
        type: paymentType,
        entityId,
      });

      setPaymentStatus('success');

      if (orderId) {
        const order = await ordersAPI.getById(orderId);

        addBooking({
          id: orderId,
          type: 'order',
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          amount: order.totalAmount || order.amount,
          status: order.paymentStatus || 'paid',
          createdAt: order.createdAt || new Date().toISOString(),
          orderId: orderId,
        });

        emit('payment_completed', {
          type: 'order',
          orderId,
          amount: order.totalAmount || order.amount,
          paymentMethod: 'offline',
          timestamp: new Date().toISOString(),
        });

        toast({
          title: 'Payment Confirmed',
          description: 'Your order has been confirmed. Please pay at the counter.',
        });
        setTimeout(() => {
          navigate('/order-confirmation', {
            state: { order },
          });
        }, 1500);
      } else if (reservationId) {
        if (response.requiresApproval) {
          addBooking({
            id: reservationId,
            type: 'reservation',
            customerName: customerName || 'Customer',
            customerPhone: customerPhone || '',
            amount: amount || 0,
            status: 'pending_approval',
            createdAt: new Date().toISOString(),
            reservationId: reservationId,
            activityId: activity?.type || activity?.id,
            durationMinutes: duration || 0,
          });

          toast({
            title: 'Payment Recorded',
            description: 'Your cash payment has been recorded. Waiting for admin approval to assign system.',
          });
          setTimeout(() => {
            navigate('/my-bookings');
          }, 2000);
          return;
        }
        if (response.sessionId) {
          const session = await sessionsAPI.getById(response.sessionId);

          updateBooking(reservationId, {
            sessionId: response.sessionId,
            status: 'active',
          });

          emit('payment_completed', {
            type: 'reservation',
            reservationId,
            sessionId: response.sessionId,
            amount: amount || session.baseAmount || session.amount,
            paymentMethod: 'offline',
            timestamp: new Date().toISOString(),
          });

          toast({
            title: 'Payment Confirmed',
            description: 'Your session has started. Please pay at the counter.',
          });
          sessionStorage.setItem('currentSession', JSON.stringify(session));
          setTimeout(() => {
            navigate('/session', {
              state: { session },
            });
          }, 1500);
        } else {
          // Cash bookings always wait for staff approval; there is nothing to confirm here.
          throw new Error('Could not record your cash payment. Please ask staff at the counter.');
        }
      } else if (sessionId) {
        const session = await sessionsAPI.getById(sessionId);
        toast({
          title: 'Payment Confirmed',
          description: 'Your session has started. Please pay at the counter.',
        });
        sessionStorage.setItem('currentSession', JSON.stringify(session));
        setTimeout(() => {
          navigate('/session', {
            state: { session },
          });
        }, 1500);
      }
    } catch (error: any) {
      setPaymentStatus('failed');
      setIsProcessing(false);
      toast({
        title: 'Payment Error',
        description: error.message || 'An error occurred. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const handleOnlinePayment = async () => {
    setIsProcessing(true);
    setPaymentStatus('processing');

    try {
      const paymentOrder = await paymentsAPI.createOrder({
        amount: finalAmount || amount || 0,
        type: paymentType,
        entityId,
        customerName: customerName || 'Customer',
        customerPhone: customerPhone || '',
      });

      if (!window.Razorpay) {
        throw new Error('Razorpay SDK not loaded');
      }

      const options = {
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        order_id: paymentOrder.orderId,
        name: venue?.name ?? 'Joyrack',
        description,
        handler: async (response: any) => {
          try {
            const verifyResult = await paymentsAPI.verify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              type: paymentType,
              entityId,
            });

            setPaymentStatus('success');

            if (orderId) {
              const order = await ordersAPI.getById(orderId);
              toast({
                title: 'Payment Successful',
                description: 'Your order has been confirmed.',
              });
              setTimeout(() => {
                navigate('/order-confirmation', {
                  state: { order },
                });
              }, 1500);
            } else if (reservationId) {
              if (verifyResult.queued) {
                addBooking({
                  id: reservationId,
                  type: 'reservation',
                  customerName: customerName || 'Customer',
                  customerPhone: customerPhone || '',
                  amount: amount || 0,
                  status: 'payment_confirmed',
                  createdAt: new Date().toISOString(),
                  reservationId: reservationId,
                  activityId: activity?.type || activity?.id,
                  durationMinutes: duration || 0,
                });

                toast({
                  title: 'Payment Successful',
                  description: 'You have been added to the waiting queue. We will notify you when a system becomes available.',
                });
                setTimeout(() => {
                  navigate('/my-bookings');
                }, 1500);
                return;
              }

              if (!verifyResult.sessionId) {
                // Verification always starts the session or queues the booking; anything else
                // means the server could not confirm it, so don't try to start it from the browser.
                throw new Error('Payment received but the session could not be started. Please show this screen to staff.');
              }
              const session = await sessionsAPI.getById(verifyResult.sessionId);

              addBooking({
                id: reservationId,
                type: 'reservation',
                customerName: customerName || 'Customer',
                customerPhone: customerPhone || '',
                amount: amount || session.finalAmount || session.amount || 0,
                status: 'active',
                createdAt: new Date().toISOString(),
                reservationId: reservationId,
                sessionId: session.id,
                activityId: activity?.type || activity?.id,
                durationMinutes: duration || 0,
              });

              toast({
                title: 'Payment Successful',
                description: 'Your session has started.',
              });
              sessionStorage.setItem('currentSession', JSON.stringify(session));
              setTimeout(() => {
                navigate('/session', {
                  state: { session },
                });
              }, 1500);
            } else if (sessionId) {
              const sessionData = await sessionsAPI.getById(sessionId);
              toast({
                title: 'Payment Successful',
                description: isChallengeSession && challengeWinner
                  ? `${challengeWinner} has paid for everyone's session.`
                  : 'Your session has started.',
              });
              sessionStorage.setItem('currentSession', JSON.stringify(sessionData));
              setTimeout(() => {
                navigate('/session', {
                  state: { session: sessionData },
                });
              }, 1500);
            }
          } catch (error: any) {
            setPaymentStatus('failed');
            toast({
              title: 'Payment Verification Failed',
              description: error.message || 'Please contact support.',
              variant: 'destructive',
            });
            setIsProcessing(false);
          }
        },
        prefill: {
          name: customerName || '',
          contact: customerPhone || '',
        },
        theme: {
          color: '#0EA5E9',
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
            setPaymentStatus('idle');
            setSelectedPaymentMode(null);
            setPaymentMode(null);
          },
        },
      };

      const razorpay = new window.Razorpay(options);
      razorpay.open();
    } catch (error: any) {
      setPaymentStatus('failed');
      setIsProcessing(false);
      toast({
        title: 'Payment Error',
        description: error.message || 'An error occurred. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const total = finalAmount || amount || session?.finalAmount || session?.amount || 0;
  const venueQr = bookingRequest?.qrContext || qrContext || getQRContext();
  const remoteBooking = paymentType === 'reservation' && !(venueQr?.tableId || venueQr?.zoneId || venueQr?.branchId);
  const title = isChallengeSession ? 'Challenge session' : orderId ? 'Food order' : activity?.name || 'Your booking';

  const methods = [
    {
      id: 'online' as const,
      icon: CreditCard,
      label: 'Pay online',
      body: 'UPI, cards or netbanking. Fastest.',
    },
    {
      id: 'cash' as const,
      icon: Banknote,
      label: 'Pay at the counter',
      body: orderId ? 'Pay cash when your order arrives.' : 'Staff confirm your booking and start your time.',
    },
  ];

  const confirm = () => {
    if (paymentMode === 'cash') handleCashPayment();
    else if (paymentMode === 'online') handleOnlinePayment();
  };

  if (paymentStatus === 'success') {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center p-5">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm text-center"
          role="status"
        >
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-free/15">
            <CheckCircle className="h-8 w-8 text-free" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-bold text-foreground">
            {paymentMode === 'cash' ? 'Booking confirmed' : 'Payment received'}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {paymentMode === 'cash' ? 'Pay at the counter. Taking you to your booking…' : 'Taking you to your booking…'}
          </p>
        </motion.div>
      </div>
    );
  }

  const summary = (
    <dl className="space-y-2.5 text-sm">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">{orderId ? 'Order' : 'Activity'}</dt>
        <dd className="text-right font-medium text-foreground">{title}</dd>
      </div>
      {!orderId && duration ? (
        <div className="tabular flex justify-between gap-4">
          <dt className="text-muted-foreground">Duration</dt>
          <dd className="font-medium text-foreground">{formatDuration(Number(duration))}</dd>
        </div>
      ) : null}
      {isChallengeSession && session?.challengeData && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Players</dt>
          <dd className="text-right font-medium text-foreground">
            {session.challengeData.players?.map((p: any) => p.name).join(', ')}
          </dd>
        </div>
      )}
      {challengeWinner && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Paying for everyone</dt>
          <dd className="font-medium text-foreground">{challengeWinner}</dd>
        </div>
      )}
      <div className="tabular flex items-baseline justify-between border-t border-border pt-4">
        <dt className="font-semibold text-foreground">Total</dt>
        <dd className="font-display text-2xl font-bold text-foreground">{formatCurrency(total)}</dd>
      </div>
    </dl>
  );

  const actionLabel = isProcessing
    ? 'Processing…'
    : paymentMode === 'cash'
      ? "Confirm, I'll pay at the counter"
      : paymentMode === 'online'
        ? `Pay ${formatCurrency(total)}`
        : 'Choose how to pay';

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-lg px-5 pb-36 pt-4 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10 lg:px-8 lg:pb-16 lg:pt-8">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => navigate(-1)} disabled={isProcessing}>
            <ArrowLeft />
            Back
          </Button>
          <h1 className="mt-2 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">Payment</h1>
          <p className="mt-1 text-muted-foreground">Choose how you'd like to pay.</p>

          {paymentStatus === 'failed' && (
            <div role="alert" className="mt-6 flex gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-foreground">
                <span className="font-semibold">The payment didn't go through.</span> No money was taken. Try again or pay at the counter.
              </p>
            </div>
          )}

          <fieldset className="mt-8" disabled={isProcessing}>
            <legend className="mb-3 font-display text-[15px] font-bold text-foreground">Payment method</legend>
            <div className="space-y-2.5" role="radiogroup">
              {methods.map((m) => {
                const active = paymentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPaymentMode(m.id)}
                    className={cn(
                      'flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                      active ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/40',
                    )}
                  >
                    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', active ? 'bg-primary text-primary-foreground' : 'bg-raised text-foreground')}>
                      <m.icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-foreground">{m.label}</span>
                      <span className="block text-sm text-muted-foreground">{m.body}</span>
                    </span>
                    <span
                      className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-primary' : 'border-muted-foreground/40')}
                      aria-hidden
                    >
                      {active && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {remoteBooking && paymentMode !== 'cash' && (
            <p className="mt-5 flex gap-2.5 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm text-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Booking from outside {venueName(venue)}? Your station is held after you pay, and your time starts when you check in at the venue.
              </span>
            </p>
          )}

          <section className="mt-8 rounded-2xl border border-border bg-card p-4 lg:hidden" aria-label="Summary">
            {summary}
          </section>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground lg:justify-start">
            <Lock className="h-3.5 w-3.5" />
            Online payments are processed securely by Razorpay.
          </p>
        </div>

        <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Summary">
          <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
            <h2 className="mb-4 font-display text-lg font-bold text-foreground">Summary</h2>
            {summary}
            <Button size="lg" className="mt-5 h-12 w-full" onClick={confirm} disabled={!paymentMode || isProcessing}>
              {actionLabel}
            </Button>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/90 backdrop-blur-xl supports-[backdrop-filter]:bg-background/75 lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-4 px-5 pt-3 pb-safe">
          <div className="tabular min-w-0">
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="font-display text-xl font-bold text-foreground">{formatCurrency(total)}</div>
          </div>
          <Button size="lg" className="h-12 flex-1" onClick={confirm} disabled={!paymentMode || isProcessing}>
            {actionLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
