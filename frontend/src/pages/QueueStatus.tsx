import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Clock, ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { queueAPI, reservationsAPI } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useWebSocket } from '@/hooks/useWebSocket';
import { QueuePromptDialog } from '@/components/QueuePromptDialog';
import { useBookingHistory } from '@/hooks/useBookingHistory';

export default function QueueStatus() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { removeBooking } = useBookingHistory();
  const { on, isConnected, joinRoom, emit } = useWebSocket({ namespace: 'customer' });
  
  const reservationId = location.state?.reservationId;
  const initialPosition = location.state?.queuePosition || 0;
  const activityName = location.state?.activityName || 'Activity';

  const [position, setPosition] = useState(initialPosition);
  const [loading, setLoading] = useState(true);
  const [queuePromptOpen, setQueuePromptOpen] = useState(false);
  const [queuePromptData, setQueuePromptData] = useState<any>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!reservationId) {
      navigate('/');
      return;
    }

    if (isConnected) {
      joinRoom(`reservation:${reservationId}`);
      const storedPhone = sessionStorage.getItem('customerPhone') || localStorage.getItem('customerPhone');
      if (storedPhone) {
        emit('register_customer', { phone: storedPhone });
      }
    }
  }, [reservationId, isConnected, joinRoom, emit, navigate]);

  useEffect(() => {
    if (!isConnected || !reservationId) return;

    const cleanupStatus = on('queue_status', (data: any) => {
      if (data.reservationId === reservationId) {
        setPosition(data.position);
        toast({
          title: 'Queue Update',
          description: data.message,
        });
      }
    });

    const cleanupResource = on('queue_resource_available', (data: any) => {
      if (data.reservationId === reservationId) {
        setQueuePromptData(data);
        setQueuePromptOpen(true);
      }
    });

    return () => {
      cleanupStatus();
      cleanupResource();
    };
  }, [isConnected, reservationId, on, toast]);

  useEffect(() => {
    const loadQueueStatus = async () => {
      if (!reservationId) return;
      
      try {
        const status = await queueAPI.getQueueStatus(reservationId);
        if (status) {
          setPosition(status.position);
        }
      } catch (error) {
        console.error('Failed to load queue status:', error);
      } finally {
        setLoading(false);
      }
    };

    loadQueueStatus();
  }, [reservationId]);

  const handlePay = async () => {
    if (!queuePromptData || !reservationId) return;

    setProcessing(true);
    try {
      const reservation = await reservationsAPI.getById(reservationId);
      
      navigate('/payment', {
        state: {
          reservationId,
          amount: queuePromptData.amount,
          activity: {
            id: queuePromptData.activityId,
            name: queuePromptData.activityName,
          },
          bookingRequest: {
            activityId: queuePromptData.activityId,
            unitId: queuePromptData.unitId,
            duration: queuePromptData.duration,
            customerName: reservation.customerName,
            customerPhone: reservation.customerPhone,
            qrContext: reservation.qrContext || {},
          },
          fromQueue: true,
        },
      });
      setQueuePromptOpen(false);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to proceed to payment',
        variant: 'destructive',
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleExit = async () => {
    if (!reservationId) return;

    setProcessing(true);
    try {
      await reservationsAPI.exitQueue(reservationId);
      
      removeBooking(reservationId);
      sessionStorage.removeItem('currentSession');
      sessionStorage.removeItem('customerPhone');
      localStorage.removeItem('customerPhone');
      
      toast({
        title: 'Exited Queue',
        description: 'You have successfully exited the waiting queue.',
      });

      navigate('/');
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to exit queue',
        variant: 'destructive',
      });
    } finally {
      setProcessing(false);
    }
  };

  const eta = Math.max(1, Math.ceil(position * 0.5));
  const steps = [
    { title: 'Wait for a station', body: 'Your place moves up as people finish.' },
    { title: 'Pay when we call you', body: "You'll get a prompt here the moment one frees up." },
    { title: 'Play', body: 'Your time starts once payment goes through.' },
  ];

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-lg px-5 pb-10 pt-4 lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-x-12 lg:px-8 lg:pt-10">
        <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground lg:col-span-2 lg:justify-self-start" onClick={() => navigate('/')}>
          <ArrowLeft />
          Home
        </Button>

        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="mt-4 overflow-hidden rounded-3xl border border-border bg-card p-6 text-center shadow-soft lg:row-span-2 lg:p-10"
          aria-live="polite"
        >
          <span className="chip bg-free/15 text-free">
            <span className="dot dot-free live" aria-hidden />
            Live
          </span>
          <p className="mt-5 text-sm text-muted-foreground">You're in line for {activityName}</p>
          {loading ? (
            <div className="mx-auto mt-3 h-24 w-28 animate-pulse rounded-2xl bg-raised" />
          ) : (
            <>
              <p className="tabular mt-1 font-display text-[5.5rem] font-bold leading-none tracking-[-0.05em] text-foreground">
                {position === 1 ? 'Next' : `#${position}`}
              </p>
              <p className="tabular mt-4 inline-flex items-center gap-2 rounded-lg bg-raised px-3 py-1.5 text-sm text-foreground">
                <Clock className="h-4 w-4 text-muted-foreground" />
                About {eta} min wait
              </p>
            </>
          )}
        </motion.section>

        <section aria-labelledby="next-heading" className="mt-8 lg:mt-4">
          <h2 id="next-heading" className="font-display text-[15px] font-bold text-foreground">What happens next</h2>
          <ol className="mt-4 space-y-0">
            {steps.map((step, i) => (
              <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
                {i < steps.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-border" aria-hidden />}
                <span
                  className={cn(
                    'tabular flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                    i === 0 ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground',
                  )}
                >
                  {i + 1}
                </span>
                <span className="pt-1">
                  <span className="block font-semibold text-foreground">{step.title}</span>
                  <span className="block text-sm text-muted-foreground">{step.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <Button
          variant="outline"
          size="lg"
          className="mt-10 w-full rounded-2xl text-destructive hover:text-destructive lg:col-start-2 lg:mt-8"
          onClick={handleExit}
          disabled={processing}
        >
          Leave the queue
        </Button>
      </div>

      {queuePromptData && (
        <QueuePromptDialog
          open={queuePromptOpen}
          onOpenChange={setQueuePromptOpen}
          onPay={handlePay}
          onExit={handleExit}
          activityName={queuePromptData.activityName}
          unitName={queuePromptData.unitName}
          amount={queuePromptData.amount}
          duration={queuePromptData.duration}
          loading={processing}
        />
      )}
    </div>
  );
}
