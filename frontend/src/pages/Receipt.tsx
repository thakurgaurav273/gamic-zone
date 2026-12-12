import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Download, Share2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { sessionsAPI, ordersAPI } from '@/lib/api';
import { formatCurrency, formatDuration } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useVenue, venueName } from "@/hooks/useVenue";

export default function Receipt() {
  const venue = useVenue();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const [receiptData, setReceiptData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const initializedRef = useRef(false);
  const toastRef = useRef(toast);
  const navigateRef = useRef(navigate);

  // Update refs when they change
  useEffect(() => {
    toastRef.current = toast;
    navigateRef.current = navigate;
  }, [toast, navigate]);

  useEffect(() => {
    // Only run once - use ref to prevent re-runs
    if (initializedRef.current) return;
    initializedRef.current = true;

    // Extract values from location.state
    const state = location.state;
    const session = state?.session;
    const order = state?.order;
    const sessionId = state?.sessionId;
    const orderId = state?.orderId;

    // Handle session from state
    if (session) {
      setReceiptData({ type: 'session', data: session });
      setLoading(false);
      return;
    }

    // Handle order from state
    if (order) {
      setReceiptData({ type: 'order', data: order });
      setLoading(false);
      return;
    }

    // Fetch session from API
    if (sessionId) {
      sessionsAPI.getById(sessionId)
        .then(sessionData => {
          setReceiptData({ type: 'session', data: sessionData });
          setLoading(false);
        })
        .catch(error => {
          console.error('Error loading session:', error);
          setLoading(false);
          toastRef.current({
            title: 'Error',
            description: 'Could not load receipt data.',
            variant: 'destructive',
          });
          // Use setTimeout to avoid navigation during render
          setTimeout(() => {
            navigateRef.current('/', { replace: true });
          }, 100);
        });
      return;
    }

    // Fetch order from API
    if (orderId) {
      ordersAPI.getById(orderId)
        .then(orderData => {
          setReceiptData({ type: 'order', data: orderData });
          setLoading(false);
        })
        .catch(error => {
          console.error('Error loading order:', error);
          setLoading(false);
          toastRef.current({
            title: 'Error',
            description: 'Could not load receipt data.',
            variant: 'destructive',
          });
          // Use setTimeout to avoid navigation during render
          setTimeout(() => {
            navigateRef.current('/', { replace: true });
          }, 100);
        });
      return;
    }

    // No data available
    setLoading(false);
    toastRef.current({
      title: 'No Receipt Data',
      description: 'No receipt information available.',
      variant: 'destructive',
    });
    // Use setTimeout to avoid navigation during render
    setTimeout(() => {
      navigateRef.current('/', { replace: true });
    }, 100);
  }, []); // Empty deps - only run once, refs prevent re-runs

  const handleDownload = () => {
    if (!receiptData) return;

    // Create a printable receipt
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const receipt = receiptData.data;
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Receipt - ${receipt.customerName}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            .header { text-align: center; margin-bottom: 30px; }
            .details { margin: 20px 0; }
            .row { display: flex; justify-content: space-between; margin: 10px 0; }
            .total { font-size: 18px; font-weight: bold; margin-top: 20px; padding-top: 20px; border-top: 2px solid #000; }
          </style>
        </head>
        <body>
          <div class="header">
            <img src="/joyrack-logo-on-light.svg" alt="Joyrack" style="height: 32px; width: auto; margin-bottom: 10px;" />
            <p>Digital Receipt</p>
          </div>
          <div class="details">
            <div class="row"><strong>Customer:</strong> ${receipt.customerName}</div>
            <div class="row"><strong>Phone:</strong> ${receipt.customerPhone}</div>
            <div class="row"><strong>Date:</strong> ${new Date(receipt.createdAt || receipt.startTime).toLocaleString('en-IN')}</div>
            ${receiptData.type === 'session' ? `
              <div class="row"><strong>Activity:</strong> ${receipt.activityId?.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase()) || 'N/A'}</div>
              <div class="row"><strong>Duration:</strong> ${formatDuration(receipt.durationMinutes || receipt.duration || 0)}</div>
            ` : `
              <div class="row"><strong>Items:</strong> ${receipt.items?.length || 0}</div>
            `}
            <div class="row total"><strong>Total Amount:</strong> ${formatCurrency(receipt.amount || receipt.totalAmount || receipt.baseAmount || 0)}</div>
            <div class="row"><strong>Payment Status:</strong> ${receipt.paymentStatus || 'Paid'}</div>
          </div>
        </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.print();
  };

  const handleShare = async () => {
    if (!receiptData) return;

    const receipt = receiptData.data;
    const shareData = {
      title: `Receipt - ${venueName(venue, 'Joyrack')}`,
      text: `Receipt for ${receipt.customerName}\nAmount: ${formatCurrency(receipt.amount || receipt.totalAmount || receipt.baseAmount || 0)}`,
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (error) {
        // User cancelled or error occurred
        console.error('Error sharing:', error);
      }
    } else {
      // Fallback: Copy to clipboard
      const text = `Receipt - ${venueName(venue, 'Joyrack')}\nCustomer: ${receipt.customerName}\nAmount: ${formatCurrency(receipt.amount || receipt.totalAmount || receipt.baseAmount || 0)}`;
      try {
        await navigator.clipboard.writeText(text);
        toast({
          title: 'Copied',
          description: 'Receipt details copied to clipboard.',
        });
      } catch (error) {
        console.error('Error copying to clipboard:', error);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center p-5">
        <div className="h-[28rem] w-full max-w-md animate-pulse rounded-3xl bg-raised" aria-label="Loading receipt" />
      </div>
    );
  }

  if (!receiptData) {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center max-w-md"
        >
          <h1 className="font-display text-xl font-bold text-foreground">No receipt to show</h1>
          <p className="mt-1 text-sm text-muted-foreground">Open a receipt from your bookings or the session screen.</p>
          <Button className="mt-6" onClick={() => navigate('/my-bookings', { replace: true })}>Go to bookings</Button>
        </motion.div>
      </div>
    );
  }

  const receipt = receiptData.data;
  const isSession = receiptData.type === 'session';
  const total = receipt.amount || receipt.totalAmount || receipt.baseAmount || receipt.finalAmount || 0;
  const paid = receipt.paymentStatus === 'paid' || receipt.paymentStatus === 'offline';
  const paymentLabel = receipt.paymentStatus === 'paid' ? 'Paid online' : receipt.paymentStatus === 'offline' ? 'Paid at counter' : 'Payment pending';
  const when = (d: string | Date) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const time = (d: string | Date) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const activityName = receipt.activityName || receipt.activityId?.replace(/-/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
  const minutes = receipt.durationMinutes || receipt.duration;
  const breaks = receipt.pauseHistory?.length || 0;

  const Row = ({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) => (
    <div className="flex justify-between gap-6 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('text-right font-medium text-foreground', mono && 'break-all font-mono text-xs')}>{children}</dd>
    </div>
  );

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-md px-5 pb-12 pt-4 lg:pt-10">
        <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => navigate(-1)}>
          <ArrowLeft />
          Back
        </Button>

        <motion.article
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="mt-3 overflow-hidden rounded-3xl border border-border bg-card shadow-soft"
          aria-label="Receipt"
        >
          <header className="border-b border-dashed border-border px-6 pb-5 pt-6 text-center">
            <img src="/joyrack-logo-on-light.svg" alt="Joyrack" className="mx-auto block h-7 w-auto dark:hidden" />
            <img src="/joyrack-logo-on-dark.svg" alt="Joyrack" className="mx-auto hidden h-7 w-auto dark:block" />
            <p className="mt-2 text-sm text-muted-foreground">{venueName(venue, "")}</p>
            <p className="tabular mt-5 font-display text-[2.25rem] font-bold leading-none tracking-[-0.03em] text-foreground">{formatCurrency(total)}</p>
            <span className={cn('chip mt-3', paid ? 'bg-free/15 text-free' : 'bg-accent/15 text-accent')}>{paymentLabel}</span>
          </header>

          <div className="px-6 py-5">
            <dl className="tabular">
              <Row label={isSession ? 'Activity' : 'Order'}>{isSession ? activityName || 'Session' : 'Food and drinks'}</Row>
              {isSession && receipt.unitName && <Row label="Station">{receipt.unitName}</Row>}
              <Row label="Date">{when(receipt.createdAt || receipt.startTime)}</Row>
              {isSession && receipt.startTime && receipt.endTime && (
                <Row label="Played">{time(receipt.actualStartTime || receipt.startTime)} to {time(receipt.actualEndTime || receipt.endTime)}</Row>
              )}
              {isSession && minutes && <Row label="Duration">{formatDuration(minutes)}</Row>}
              {isSession && receipt.totalPausedDuration > 0 && (
                <Row label="Breaks">{breaks > 0 ? `${breaks}, ` : ''}{formatDuration(receipt.totalPausedDuration)}</Row>
              )}
              <Row label="Name">{receipt.customerName}</Row>
              <Row label="Phone">+91 {receipt.customerPhone}</Row>
              {receipt.paymentId && <Row label="Payment ID" mono>{receipt.paymentId}</Row>}
            </dl>

            {!isSession && receipt.items && (
              <ul className="mt-4 space-y-2 border-t border-border pt-4">
                {receipt.items.map((item: any, index: number) => (
                  <li key={index} className="tabular flex items-start gap-3 text-sm">
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-raised px-1.5 text-xs font-bold text-foreground">{item.quantity || 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-foreground">{item.name || item.menuItem?.name || `Item ${index + 1}`}</span>
                      {item.notes && <span className="block text-xs text-muted-foreground">{item.notes}</span>}
                    </span>
                    <span className="text-foreground">{formatCurrency((item.price || 0) * (item.quantity || 1))}</span>
                  </li>
                ))}
              </ul>
            )}

            {isSession && receipt.baseAmount && receipt.extensionAmount > 0 && (
              <dl className="tabular mt-4 border-t border-border pt-3">
                <Row label="Booking">{formatCurrency(receipt.baseAmount)}</Row>
                <Row label="Added time">{formatCurrency(receipt.extensionAmount)}</Row>
              </dl>
            )}

            <div className="tabular mt-4 flex items-baseline justify-between border-t border-border pt-4">
              <span className="font-semibold text-foreground">Total</span>
              <span className="font-display text-xl font-bold text-foreground">{formatCurrency(total)}</span>
            </div>
          </div>
        </motion.article>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={handleDownload}>
            <Download />
            Download
          </Button>
          <Button variant="outline" size="lg" onClick={handleShare}>
            <Share2 />
            Share
          </Button>
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">Thanks for playing at {venueName(venue)}.</p>
      </div>
    </div>
  );
}
