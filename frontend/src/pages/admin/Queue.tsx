import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { QueueItemCard } from "@/components/admin/QueueItemCard";
import { ServiceType, SERVICES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { RefreshCw, Users, Gamepad2, UtensilsCrossed, Car, CircleDot, Coffee, PartyPopper } from "lucide-react";
import { queueAPI } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { EmptyState, ErrorState, LoadingCards, PageHeader, loadErrorMessage } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { UserPlus } from "lucide-react";
import { WalkInModal } from "@/components/admin/WalkInModal";

type FilterType = ServiceType | 'all';
type TabType = 'all' | 'bookings' | 'orders';

// Get icon component based on service type
const getServiceIcon = (serviceId: ServiceType | string): React.ReactElement => {
  const iconClass = "h-4 w-4";
  const serviceLower = serviceId.toLowerCase();

  if (serviceLower === 'playstation') {
    return <Gamepad2 className={iconClass} />;
  } else if (serviceLower === 'racing') {
    return <Car className={iconClass} />;
  } else if (serviceLower === 'snooker') {
    return <CircleDot className={iconClass} />;
  } else if (serviceLower === 'general') {
    return <Coffee className={iconClass} />;
  } else {
    return <CircleDot className={iconClass} />;
  }
};

export default function AdminQueue() {
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [allQueue, setAllQueue] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const authToken = localStorage.getItem('authToken');
  const isRemovingRef = useRef<Set<string>>(new Set());
  const { on, isConnected } = useWebSocket({
    namespace: 'admin',
    authToken: authToken || undefined,
  });

  // Load queue data
  const loadQueue = useCallback(async () => {
    try {
      setRefreshing(true);
      const response = await queueAPI.getQueue(); // Load all data
      setAllQueue(response.queue || []);
      setStats(response.stats);
      setLoadError(null);
    } catch (error: any) {
      console.error('Error loading queue:', error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const isLoadingQueueRef = useRef(false);

  const loadQueueSafe = useCallback(async () => {
    if (isLoadingQueueRef.current) return;
    isLoadingQueueRef.current = true;
    try {
      await loadQueue();
    } finally {
      setTimeout(() => {
        isLoadingQueueRef.current = false;
      }, 500);
    }
  }, [loadQueue]);

  // Listen for real-time updates
  useEffect(() => {
    if (!isConnected) return;

    const cleanupBooking = on('booking_created', () => {
      loadQueueSafe();
    });

    const cleanupOrder = on('order_created', () => {
      loadQueueSafe();
    });

    const cleanupPayment = on('payment_completed', () => {
      loadQueueSafe();
    });

    const cleanupQueueUpdate = on('queue_updated', () => {
      loadQueueSafe();
    });

    const cleanupPendingApproval = on('pending_approval', () => {
      loadQueueSafe();
    });

    const cleanupApprovalProcessed = on('approval_processed', () => {
      loadQueueSafe();
    });

    return () => {
      cleanupBooking();
      cleanupOrder();
      cleanupPayment();
      cleanupQueueUpdate();
      cleanupPendingApproval();
      cleanupApprovalProcessed();
    };
  }, [isConnected, on, loadQueueSafe]);

  // Filter queue based on tab and service filter
  const getFilteredQueue = () => {
    let filtered = [...allQueue];

    // Filter by tab (bookings vs orders)
    if (activeTab === 'bookings') {
      filtered = filtered.filter(entry => entry.type === 'reservation' || entry.type === 'session');
    } else if (activeTab === 'orders') {
      filtered = filtered.filter(entry => entry.type === 'order');
    }

    // Filter by service type
    if (activeFilter !== 'all') {
      filtered = filtered.filter(entry => entry.service === activeFilter);
    }

    // Recalculate positions
    return filtered.map((entry, index) => ({
      ...entry,
      position: index + 1,
    }));
  };

  const filteredQueue = getFilteredQueue();

  // Calculate tab counts
  const bookingsCount = allQueue.filter(e => e.type === 'reservation' || e.type === 'session').length;
  const ordersCount = allQueue.filter(e => e.type === 'order').length;

  // Filters come from what is actually waiting at this venue, not a fixed list of activities.
  const serviceIds = Array.from(new Set(allQueue.map((e) => e.service).filter(Boolean))) as ServiceType[];
  const labelFor = (id: string) =>
    id === 'general' ? 'Food' : allQueue.find((e) => e.service === id && e.activityName && e.activityName !== 'Unknown Activity')?.activityName ?? id.charAt(0).toUpperCase() + id.slice(1);
  const filters: { id: FilterType; label: string; icon?: React.ReactElement; count: number }[] = [
    { id: 'all', label: 'All', icon: <Users className="h-4 w-4" />, count: allQueue.length },
    ...serviceIds.map((id) => ({
      id,
      label: labelFor(id),
      icon: getServiceIcon(id),
      count: allQueue.filter((e) => e.service === id).length,
    })),
  ];

  const handleAssign = async (entry: any) => {
    try {
      // For pending_approval reservations, use approval endpoint
      if (entry.type === 'reservation' && entry.reservationStatus === 'pending_approval') {
        await queueAPI.approveCashPayment(entry.id);
        toast({
          title: "Payment Approved",
          description: "Cash payment approved and session started.",
        });
      } else {
        await queueAPI.assign(entry.id, entry.type);
        toast({
          title: "Customer Assigned",
          description: entry.type === 'reservation'
            ? "Reservation confirmed and session started."
            : entry.type === 'order'
              ? "Order confirmed."
              : "Session activated.",
        });
      }
      // Reload queue to reflect changes
      loadQueue();
    } catch (error: any) {
      toast({
        title: "Assignment Failed",
        description: error.message || "Could not assign customer.",
        variant: "destructive",
      });
    }
  };

  const handleRemove = async (entry: any) => {
    const entryId = entry.id;
    if (isRemovingRef.current.has(entryId)) return;

    confirm({
      title: "Remove from Queue?",
      description: `Are you sure you want to remove ${entry.name} from the queue?`,
      variant: "destructive",
      confirmText: "Remove",
      cancelText: "Cancel",
      onConfirm: async () => {
        if (isRemovingRef.current.has(entryId)) return;
        isRemovingRef.current.add(entryId);

        try {
          await queueAPI.remove(entry.id, entry.type);
          toast({
            title: "Removed from Queue",
            description: entry.type === 'reservation'
              ? "Reservation cancelled."
              : entry.type === 'order'
                ? "Order cancelled."
                : "Session ended.",
            variant: "destructive",
          });
          loadQueue();
        } catch (error: any) {
          toast({
            title: "Removal Failed",
            description: error.message || "Could not remove from queue.",
            variant: "destructive",
          });
          isRemovingRef.current.delete(entryId);
          throw error;
        } finally {
          setTimeout(() => {
            isRemovingRef.current.delete(entryId);
          }, 1000);
        }
      },
    });
  };

  return (
    <>
      {/* Header */}
      <PageHeader
        title="Queue"
        description="Players waiting for a station and food orders waiting for the kitchen, oldest first."
        actions={
          <>
            <Button variant="outline" size="icon" onClick={loadQueue} disabled={refreshing} aria-label="Refresh">
              <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            </Button>
            <Button onClick={() => setIsWalkInModalOpen(true)}>
              <UserPlus />
              Add walk-in
            </Button>
          </>
        }
      />
      {loadError && !loading && allQueue.length === 0 ? (
        <ErrorState message={loadError} onRetry={loadQueue} />
      ) : (
      <>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as TabType)} className="mb-6">
        <TabsList className="mb-4 grid w-full grid-cols-3 sm:inline-flex sm:w-auto">
          <TabsTrigger value="all" className="flex items-center gap-2">
            <Users className="w-4 h-4" />
            All
            <span className="tabular ml-1 rounded bg-background/60 px-1.5 text-xs font-medium">
              {allQueue.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="bookings" className="flex items-center gap-2">
            <Gamepad2 className="w-4 h-4" />
            Stations
            <span className="tabular ml-1 rounded bg-background/60 px-1.5 text-xs font-medium">
              {bookingsCount}
            </span>
          </TabsTrigger>
          <TabsTrigger value="orders" className="flex items-center gap-2">
            <UtensilsCrossed className="w-4 h-4" />
            Food
            <span className="tabular ml-1 rounded bg-background/60 px-1.5 text-xs font-medium">
              {ordersCount}
            </span>
          </TabsTrigger>
        </TabsList>

        {/* Service Filters */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap gap-2 mb-4 pb-4 border-b border-border"
        >
          {filters.map((filter) => {
            // Calculate count for current tab
            let count = 0;
            if (activeTab === 'all') {
              count = filter.count;
            } else if (activeTab === 'bookings') {
              count = allQueue.filter(e =>
                (e.type === 'reservation' || e.type === 'session') &&
                e.service === filter.id
              ).length;
            } else if (activeTab === 'orders') {
              count = allQueue.filter(e =>
                e.type === 'order' &&
                e.service === filter.id
              ).length;
            }

            return (
              <button
                key={filter.id}
                onClick={() => setActiveFilter(filter.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                  activeFilter === filter.id
                    ? "border-primary/40 bg-primary/10 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {filter.icon && (
                  <span className={cn(
                    "flex items-center",
                    activeFilter === filter.id ? "text-primary" : "text-muted-foreground"
                  )}>
                    {filter.icon}
                  </span>
                )}
                <span>
                  {filter.label}
                </span>
                <span className="tabular min-w-[20px] rounded bg-raised px-1.5 text-center text-xs">
                  {count}
                </span>
              </button>
            );
          })}
        </motion.div>

        {/* Tab Content */}
        <TabsContent value="all" className="mt-0">
          <QueueGrid queue={filteredQueue} loading={loading} onAssign={handleAssign} onRemove={handleRemove} />
        </TabsContent>
        <TabsContent value="bookings" className="mt-0">
          <QueueGrid queue={filteredQueue} loading={loading} onAssign={handleAssign} onRemove={handleRemove} />
        </TabsContent>
        <TabsContent value="orders" className="mt-0">
          <QueueGrid queue={filteredQueue} loading={loading} onAssign={handleAssign} onRemove={handleRemove} />
        </TabsContent>
      </Tabs>
      </>
      )}

      <ConfirmationDialog />
      <WalkInModal
        isOpen={isWalkInModalOpen}
        onClose={() => setIsWalkInModalOpen(false)}
        onSuccess={loadQueue}
      />
    </>
  );
}

// Queue Grid Component
function QueueGrid({
  queue,
  loading,
  onAssign,
  onRemove
}: {
  queue: any[];
  loading: boolean;
  onAssign: (entry: any) => void;
  onRemove: (entry: any) => void;
}) {
  if (loading) {
    return <LoadingCards count={3} />;
  }

  if (queue.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Nobody's waiting"
        body="When every station is busy, players who book join this queue. You assign them the moment a station frees up."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {queue.map((entry, index) => (
        <motion.div
          key={entry.id}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05 }}
        >
          <QueueItemCard
            entry={entry}
            onAssign={() => onAssign(entry)}
            onRemove={() => onRemove(entry)}
          />
        </motion.div>
      ))}
    </div>
  );
}
