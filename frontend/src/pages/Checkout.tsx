import { useState, useEffect } from 'react';
import { VenueChip } from "@/components/VenueGate";
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import { getCustomerProfile } from '@/lib/customerAuth';
import { getQRContext } from '@/lib/qr-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CartItem, QRContext } from '@/lib/types';
import { formatCurrency } from '@/lib/types';
import { ordersAPI } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useBookingHistory } from '@/hooks/useBookingHistory';
import { useWebSocket } from '@/hooks/useWebSocket';
import Payment from './Payment';

export default function Checkout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { addBooking } = useBookingHistory();
  const { emit, on, joinRoom, isConnected } = useWebSocket({ namespace: 'customer' });

  const cart = (location.state?.cart || []) as CartItem[];
  const qrContext = (location.state?.qrContext || getQRContext()) as QRContext;
  const sessionId = location.state?.sessionId as string | undefined;

  const signedIn = getCustomerProfile();
  const [customerName, setCustomerName] = useState(signedIn?.name || '');
  const [customerPhone, setCustomerPhone] = useState(signedIn?.phone || '');
  const [submitting, setSubmitting] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  const subtotal = cart.reduce((sum, item) => sum + item.menuItem.price * item.quantity, 0);
  const totalAmount = subtotal;

  // Register customer phone and listen for order status updates
  useEffect(() => {
    if (!isConnected || !customerPhone) return;

    // Register customer phone when entered
    const normalizedPhone = customerPhone.replace(/\D/g, '');
    if (normalizedPhone.length >= 10) {
      emit('register_customer', { phone: normalizedPhone });
    }

    // Listen for order status updates
    const cleanupOrder = on('order_status_update', (data: any) => {
      if (data.orderId) {
        toast({
          title: data.status === 'preparing' ? 'Order Being Prepared!' :
                 data.status === 'ready' ? 'Order Ready!' :
                 data.status === 'served' ? 'Order Served!' :
                 data.status === 'cancelled' ? 'Order Cancelled' : 'Order Updated',
          description: data.message || 'Your order status has been updated.',
          variant: data.status === 'cancelled' ? 'destructive' : 'default',
        });
        
        // Update booking history if order exists
        if (orderId && data.orderId === orderId) {
          // Status will be updated via booking history hook if needed
        }
      }
    });

    return () => {
      cleanupOrder();
    };
  }, [isConnected, customerPhone, emit, on, toast, orderId]);

  const updateQuantity = (itemId: string, delta: number) => {
    toast({
      title: 'Please go back to update cart',
      variant: 'destructive',
    });
  };

  const handleProceedToPayment = async (e: React.FormEvent) => {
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

    setSubmitting(true);
    try {
      // Create order first
      const order = await ordersAPI.create({
        items: cart.map(item => ({
          menuItemId: item.menuItem.id,
          quantity: item.quantity,
          notes: item.notes,
        })),
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, ''),
        qrContext,
        sessionId,
      });

      // Track order in history
      addBooking({
        id: order.id,
        type: 'order',
        customerName: customerName.trim(),
        customerPhone: customerPhone.replace(/\D/g, ''),
        amount: totalAmount,
        status: 'pending',
        createdAt: new Date().toISOString(),
        orderId: order.id,
      });

      // Register customer and join order room
      const normalizedPhone = customerPhone.replace(/\D/g, '');
      emit('register_customer', { phone: normalizedPhone });
      joinRoom(`order:${order.id}`);

      // Emit order created event to admin
      emit('order_created', {
        orderId: order.id,
        customerName: customerName.trim(),
        customerPhone: normalizedPhone,
        amount: totalAmount,
        itemCount: cart.length,
        qrContext,
        timestamp: new Date().toISOString(),
      });

      setOrderId(order.id);
      setShowPayment(true);
    } catch (error: any) {
      toast({
        title: "Couldn't place your order",
        description: error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (showPayment && orderId) {
    return (
      <Payment
        orderId={orderId}
        amount={totalAmount}
        customerName={customerName}
        customerPhone={customerPhone}
        qrContext={qrContext}
        sessionId={sessionId}
      />
    );
  }

  const itemCount = cart.reduce((n, i) => n + i.quantity, 0);
  const where = qrContext.tableId ? `Table ${qrContext.tableId}` : sessionId ? 'your station' : null;
  const backToMenu = () => navigate('/menu', { state: { qrContext, sessionId } });

  if (cart.length === 0) {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-3xl border border-dashed border-border px-6 py-12 text-center">
          <ShoppingBag className="mx-auto h-8 w-8 text-muted-foreground/60" />
          <p className="mt-4 font-display text-base font-bold text-foreground">Your order is empty</p>
          <p className="mt-1 text-sm text-muted-foreground">Add something from the menu first.</p>
          <Button className="mt-6" onClick={backToMenu}>Back to the menu</Button>
        </div>
      </div>
    );
  }

  const summary = (
    <div className="space-y-4">
      <ul className="space-y-3">
        {cart.map((item) => (
          <li key={item.menuItem.id} className="flex items-center gap-3 text-sm">
            <span className="tabular flex h-6 min-w-6 items-center justify-center rounded-md bg-raised px-1.5 text-xs font-bold text-foreground">
              {item.quantity}
            </span>
            <span className="min-w-0 flex-1 truncate text-foreground">{item.menuItem.name}</span>
            <span className="tabular text-muted-foreground">{formatCurrency(item.menuItem.price * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="tabular flex items-baseline justify-between border-t border-border pt-4">
        <span className="text-sm font-semibold text-foreground">Total</span>
        <span className="font-display text-2xl font-bold text-foreground">{formatCurrency(totalAmount)}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-lg px-5 pb-36 pt-4 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10 lg:px-8 lg:pb-16 lg:pt-8">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={backToMenu}>
            <ArrowLeft />
            Edit order
          </Button>
          <h1 className="mt-2 font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">Checkout</h1>
            <VenueChip prefix="At" className="mt-2" />
          <p className="mt-1 text-muted-foreground">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}{where ? `, brought to ${where}` : ''}.
          </p>

          <form id="checkout-form" onSubmit={handleProceedToPayment} className="mt-8 space-y-8">
            <section aria-labelledby="co-details" className="space-y-4">
              <div>
                <h2 id="co-details" className="font-display text-[15px] font-bold text-foreground">Your details</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {signedIn ? 'Filled in from your account.' : "We'll use your number to tell you when it's ready."}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  placeholder="Your name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                  className="h-12 bg-card"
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
            </section>

            <section aria-labelledby="co-summary" className="rounded-2xl border border-border bg-card p-4 lg:hidden">
              <h2 id="co-summary" className="mb-3 font-display text-[15px] font-bold text-foreground">Your order</h2>
              {summary}
            </section>
          </form>
        </div>

        <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Order summary">
          <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
            <h2 className="mb-4 font-display text-lg font-bold text-foreground">Your order</h2>
            {summary}
            <Button type="submit" form="checkout-form" size="lg" className="mt-5 h-12 w-full" disabled={submitting}>
              {submitting ? 'Placing order…' : 'Continue to payment'}
            </Button>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/90 backdrop-blur-xl supports-[backdrop-filter]:bg-background/75 lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-4 px-5 pt-3 pb-safe">
          <div className="tabular min-w-0">
            <div className="text-xs text-muted-foreground">{itemCount} {itemCount === 1 ? 'item' : 'items'}</div>
            <div className="font-display text-xl font-bold text-foreground">{formatCurrency(totalAmount)}</div>
          </div>
          <Button type="submit" form="checkout-form" size="lg" className="h-12 flex-1" disabled={submitting}>
            {submitting ? 'Placing order…' : 'Continue to payment'}
          </Button>
        </div>
      </div>
    </div>
  );
}
