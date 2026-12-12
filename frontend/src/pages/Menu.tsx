import { useState, useEffect } from 'react';
import { VenueChip } from "@/components/VenueGate";
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ShoppingBag, Plus, Minus, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getQRContext } from '@/lib/qr-context';
import { Button } from '@/components/ui/button';
import { ordersAPI } from '@/lib/api';
import { CartItem, MenuItem, QRContext } from '@/lib/types';
import { formatCurrency } from '@/lib/types';
import { MENU_ITEMS, CATEGORY_LABELS, getMenuItemsByCategory, MenuCategory } from '@/lib/constants';
import { useToast } from '@/hooks/use-toast';

export default function Menu() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const qrContext = (location.state?.qrContext || getQRContext()) as QRContext;
  const sessionId = location.state?.sessionId as string | undefined;

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | 'all'>('all');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadCategories();
    loadMenuItems();
  }, []);

  const loadCategories = async () => {
    try {
      const data = await ordersAPI.getCategories();
      if (data && data.length > 0) {
        setCategories(data);
      }
    } catch (error) {
      console.error('Failed to load categories:', error);
    }
  };

  const loadMenuItems = async () => {
    try {
      setLoading(true);
      const response = await ordersAPI.getMenuItems({ available: true, limit: 100 });
      // Real menu only; the sample menu is a local-development fallback.
      setMenuItems(response?.items ?? []);
    } catch (error) {
      console.error('Failed to load menu:', error);
      setMenuItems(import.meta.env.DEV ? (MENU_ITEMS as MenuItem[]) : []);
    } finally {
      setLoading(false);
    }
  };

  const displayItems = selectedCategory === 'all'
    ? menuItems.filter(item => item.available)
    : menuItems.filter(item => item.category === selectedCategory && item.available);

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(ci => ci.menuItem.id === item.id);
      if (existing) {
        return prev.map(ci =>
          ci.menuItem.id === item.id
            ? { ...ci, quantity: ci.quantity + 1 }
            : ci
        );
      }
      return [...prev, { menuItem: item, quantity: 1 }];
    });
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setCart(prev => {
      const item = prev.find(ci => ci.menuItem.id === itemId);
      if (!item) return prev;

      const newQuantity = item.quantity + delta;
      if (newQuantity <= 0) {
        return prev.filter(ci => ci.menuItem.id !== itemId);
      }

      return prev.map(ci =>
        ci.menuItem.id === itemId
          ? { ...ci, quantity: newQuantity }
          : ci
      );
    });
  };

  const totalAmount = cart.reduce(
    (sum, item) => sum + item.menuItem.price * item.quantity,
    0
  );

  const handleCheckout = () => {
    if (cart.length === 0) {
      toast({
        title: 'Cart is empty',
        description: 'Please add items to your cart.',
        variant: 'destructive',
      });
      return;
    }

    navigate('/checkout', {
      state: {
        cart,
        qrContext,
        sessionId,
      },
    });
  };

  const categoryList: { slug: string; name: string }[] =
    categories.length > 0
      ? categories.map((c: any) => ({ slug: c.slug, name: c.name }))
      : (['chinese', 'sandwiches', 'pasta', 'beverages'] as const).map((c) => ({ slug: c, name: CATEGORY_LABELS[c] }));

  const groups =
    selectedCategory === 'all'
      ? categoryList
          .map((c) => ({ ...c, items: displayItems.filter((it) => it.category === c.slug) }))
          .filter((g) => g.items.length > 0)
          .concat(
            (() => {
              const known = new Set(categoryList.map((c) => c.slug));
              const rest = displayItems.filter((it) => !known.has(it.category));
              return rest.length ? [{ slug: 'other', name: 'More', items: rest }] : [];
            })(),
          )
      : [{ slug: selectedCategory, name: '', items: displayItems }];

  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const where = qrContext.tableId ? `Table ${qrContext.tableId}` : sessionId ? 'Your station' : null;

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto max-w-lg pb-[calc(11rem+env(safe-area-inset-bottom))] md:max-w-3xl lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-10 lg:px-8 lg:pb-16 lg:pt-6">
        <div className="min-w-0">
        {/* Header */}
        <header className="px-5 pt-4 lg:px-0 lg:pt-0">
          <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => navigate(-1)}>
            <ArrowLeft />
            Back
          </Button>
          <div className="mt-2 flex items-end justify-between gap-4">
            <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">Food and drinks</h1>
            <VenueChip prefix="At" className="mt-2" />
            {where && (
              <span className="chip mb-1 shrink-0 bg-raised text-foreground">Delivering to {where}</span>
            )}
          </div>
        </header>

        {/* Categories */}
        <nav aria-label="Menu categories" className="sticky top-0 z-10 mt-4 border-b border-border bg-background/85 backdrop-blur-xl lg:top-16 lg:-mx-1">
          <div className="flex gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none] lg:px-1 [&::-webkit-scrollbar]:hidden">
            {[{ slug: 'all', name: 'All' }, ...categoryList].map((cat) => {
              const active = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={cn(
                    'shrink-0 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'bg-foreground text-background' : 'bg-raised text-muted-foreground hover:text-foreground',
                  )}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Items */}
        <div className="px-5 pt-5 lg:px-0">
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-raised" />)}
            </div>
          ) : groups.length === 0 ? (
            <p className="py-12 text-center text-muted-foreground">Nothing in this section right now.</p>
          ) : (
            groups.map((group) => (
              <section key={group.slug} className="mb-7" aria-label={group.name || undefined}>
                {group.name && <h2 className="mb-2 font-display text-[15px] font-bold text-foreground">{group.name}</h2>}
                <ul className="grid gap-2.5 sm:grid-cols-2">
                  {group.items.map((item) => {
                    const quantity = cart.find((ci) => ci.menuItem.id === item.id)?.quantity || 0;
                    return (
                      <li key={item.id} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-foreground">{item.name}</p>
                          {item.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>}
                          <p className="tabular mt-1 text-sm font-semibold text-foreground">{formatCurrency(item.price)}</p>
                        </div>
                        {quantity > 0 ? (
                          <div className="flex shrink-0 items-center rounded-lg bg-primary text-primary-foreground">
                            <button
                              type="button"
                              aria-label={`Remove one ${item.name}`}
                              onClick={() => updateQuantity(item.id, -1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="tabular w-5 text-center text-sm font-bold" aria-live="polite">{quantity}</span>
                            <button
                              type="button"
                              aria-label={`Add one more ${item.name}`}
                              onClick={() => updateQuantity(item.id, 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            aria-label={`Add ${item.name}`}
                            onClick={() => addToCart(item)}
                          >
                            <Plus />
                            Add
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
        </div>

        {/* Desktop: order panel */}
        <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Your order">
          <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
            <h2 className="font-display text-lg font-bold text-foreground">Your order</h2>
            {cart.length === 0 ? (
              <div className="py-10 text-center">
                <ShoppingBag className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <p className="mt-3 text-sm text-muted-foreground">Add something from the menu and it shows up here.</p>
              </div>
            ) : (
              <>
                <ul className="mt-4 space-y-3">
                  {cart.map((ci) => (
                    <li key={ci.menuItem.id} className="flex items-center gap-3 text-sm">
                      <span className="tabular flex h-6 min-w-6 items-center justify-center rounded-md bg-raised px-1.5 text-xs font-bold text-foreground">{ci.quantity}</span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{ci.menuItem.name}</span>
                      <span className="tabular text-muted-foreground">{formatCurrency(ci.menuItem.price * ci.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <div className="tabular mt-5 flex items-baseline justify-between border-t border-border pt-4">
                  <span className="text-sm font-semibold text-foreground">Total</span>
                  <span className="font-display text-2xl font-bold text-foreground">{formatCurrency(totalAmount)}</span>
                </div>
                <Button size="lg" className="mt-5 h-12 w-full rounded-2xl" onClick={handleCheckout}>
                  Checkout
                </Button>
                {where && <p className="mt-3 text-center text-xs text-muted-foreground">Delivering to {where}</p>}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Cart bar, sits above the tab bar */}
      {cart.length > 0 && (
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-3 lg:hidden"
        >
          <button
            type="button"
            onClick={handleCheckout}
            className="mx-auto flex w-full max-w-lg items-center gap-3 rounded-2xl bg-primary px-4 py-3.5 text-left text-primary-foreground shadow-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span className="relative">
              <ShoppingBag className="h-5 w-5" />
              <span className="tabular absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded bg-primary-foreground px-1 text-[10px] font-bold text-primary">
                {itemCount}
              </span>
            </span>
            <span className="flex-1 pl-1 font-semibold">View order</span>
            <span className="tabular font-display font-bold">{formatCurrency(totalAmount)}</span>
            <ChevronRight className="h-4 w-4 opacity-80" />
          </button>
        </motion.div>
      )}
    </div>
  );
}
