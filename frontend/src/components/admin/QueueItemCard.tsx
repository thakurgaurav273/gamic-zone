import { cn } from "@/lib/utils";
import { QueueEntry, getServiceById } from "@/lib/types";
import { Phone, CheckCircle, X, Clock, UtensilsCrossed, ChefHat, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";

interface QueueItemCardProps {
  entry: QueueEntry;
  onAssign?: () => void;
  onRemove?: () => void;
}

export function QueueItemCard({ entry, onAssign, onRemove }: QueueItemCardProps) {
  const serviceInfo = getServiceById(entry.service);

  const getWaitTime = () => {
    const diff = Date.now() - new Date(entry.joinedAt).getTime();
    return Math.floor(diff / (1000 * 60));
  };

  const formatJoinedTime = () => {
    return new Date(entry.joinedAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const peopleBehind = 5 - entry.position;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card",
        entry.status === 'next' && "border-primary/50"
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 p-3 md:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/10">
            <span className="tabular text-sm font-semibold text-primary">#{entry.position}</span>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere] md:text-base">{entry.name}</h3>
            <a
              href={`tel:${entry.phone}`}
              className="tabular flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:text-sm"
            >
              <Phone className="h-3 w-3" />
              {entry.phone}
            </a>
          </div>
        </div>
        <span
          className={cn(
            "px-2 py-0.5 rounded-md text-xs font-medium shrink-0 flex items-center gap-1",
            entry.type === 'order' && (entry as any).orderStatus
              ? (entry as any).orderStatus === 'preparing'
                ? "bg-primary/10 text-primary"
                : (entry as any).orderStatus === 'ready'
                  ? "bg-free/10 text-free"
                  : (entry as any).orderStatus === 'served'
                    ? "bg-muted/15 text-muted-foreground"
                    : "bg-warning/15 text-warning"
              : entry.type === 'reservation' && (entry as any).reservationStatus === 'cancelled'
                ? "bg-destructive/15 text-destructive"
                : entry.status === 'pending'
                  ? "bg-warning/15 text-warning"
                  : entry.status === 'next'
                    ? "bg-primary/15 text-primary"
                    : "bg-warning/15 text-warning"
          )}
        >
          {entry.type === 'order' && (entry as any).orderStatus ? (
            <>
              {(entry as any).orderStatus === 'preparing' && <ChefHat className="h-3 w-3" />}
              {(entry as any).orderStatus === 'ready' && <Package className="h-3 w-3" />}
              {(entry as any).orderStatus === 'served' && <CheckCircle className="h-3 w-3" />}
              {(entry as any).orderStatus === 'pending' && <Clock className="h-3 w-3" />}
              {(entry as any).orderStatus === 'preparing' ? 'Preparing' :
                (entry as any).orderStatus === 'ready' ? 'Ready' :
                  (entry as any).orderStatus === 'served' ? 'Served' : 'Pending'}
            </>
          ) : entry.type === 'reservation' && (entry as any).reservationStatus ? (
            (entry as any).reservationStatus === 'cancelled' ? (
              <>
                <X className="h-3 w-3" />
                Exited
              </>
            ) : (entry as any).reservationStatus === 'pending_approval' ? (
              <>
                <Clock className="h-3 w-3" />
                Pending Approval
              </>
            ) : entry.status === 'assigned' || (entry as any).sessionId ? (
              <>
                <CheckCircle className="h-3 w-3" />
                Assigned
              </>
            ) : (entry as any).reservationStatus === 'payment_confirmed' ? (
              <>
                <Clock className="h-3 w-3" />
                Waiting
              </>
            ) : (
              <>
                <Clock className="h-3 w-3" />
                {(entry as any).reservationStatus.replace('_', ' ')}
              </>
            )
          ) : (
            entry.status === 'assigned' ? 'Assigned' : entry.status === 'next' ? 'Next' : 'Waiting'
          )}
        </span>
      </div>

      {/* Details */}
      <div className="px-3 md:px-4 pb-3 md:pb-4">
        <div className="bg-secondary/50 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs md:text-sm">
          <div>
            <p className="text-muted-foreground">Service</p>
            <p className="font-medium text-foreground flex items-center gap-1">
              {entry.type === 'order' && <UtensilsCrossed className="h-3 w-3" />}
              {serviceInfo.name}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3" /> Wait
            </p>
            <p className="font-medium text-foreground">{getWaitTime()} min</p>
          </div>
          {entry.type === 'order' && (entry as any).itemCount ? (
            <>
              <div>
                <p className="text-muted-foreground">Items</p>
                <p className="font-medium text-foreground">{(entry as any).itemCount} items</p>
              </div>
              <div>
                <p className="text-muted-foreground">Amount</p>
                <p className="font-medium text-foreground">₹{(entry as any).amount || 0}</p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-muted-foreground">Joined</p>
                <p className="font-medium text-foreground">{formatJoinedTime()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Behind</p>
                <p className="font-medium text-foreground">{Math.max(0, peopleBehind)}</p>
              </div>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2 mt-3">
          <Button
            variant="glow"
            size="sm"
            className="flex-1"
            onClick={onAssign}
            disabled={
              !!(entry.type === 'order' && entry.orderStatus === 'served') ||
              !!(entry.type === 'reservation' && (
                entry.reservationStatus === 'cancelled' ||
                entry.reservationStatus === 'pending_payment' ||
                entry.reservationStatus === 'ended' ||
                entry.reservationStatus === 'completed' ||
                entry.status === 'assigned' ||
                !!entry.sessionId
              ))
            }
          >
            <CheckCircle className="h-4 w-4" />
            {entry.type === 'order' && (entry as any).orderStatus
              ? (entry as any).orderStatus === 'pending' ? 'Start Preparing' :
                (entry as any).orderStatus === 'preparing' ? 'Mark Ready' :
                  (entry as any).orderStatus === 'ready' ? 'Mark Served' :
                    'Assign'
              : entry.type === 'reservation' && (entry.status === 'assigned' || (entry as any).sessionId)
                ? 'Assigned'
                : entry.type === 'reservation' && (entry as any).reservationStatus === 'pending_approval'
                  ? 'Approve'
                  : 'Assign'}
          </Button>
          <Button
            variant="ghost"
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            size="icon-sm"
            onClick={onRemove}
            aria-label="Remove from queue"
            disabled={entry.type === 'order' && (entry as any).orderStatus === 'served'}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
