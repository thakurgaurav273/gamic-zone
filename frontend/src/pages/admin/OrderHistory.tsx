import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingCards, loadErrorMessage } from "@/components/admin/kit";
import { ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ordersAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart,
  User,
  Phone,
  RefreshCw,
  Calendar,
  CheckCircle,
  Clock,
  XCircle,
  Filter,
  ChevronLeft,
  ChevronRight,
  UtensilsCrossed
} from "lucide-react";
import { formatCurrency } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function OrderHistory() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [limit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [total, setTotal] = useState(0);

  useEffect(() => {
    loadOrders();
  }, [offset, statusFilter]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const allOrders = await ordersAPI.getAll(limit * 10, 0);

      // Filter by status if needed
      let filtered = allOrders;
      if (statusFilter !== 'all') {
        filtered = allOrders.filter((o: any) => o.status === statusFilter);
      }

      // Apply pagination
      const paginated = filtered.slice(offset, offset + limit);

      const processed = paginated.map((o: any) => ({
        ...o,
        createdAt: new Date(o.createdAt),
      }));

      setOrders(processed);
      setTotal(filtered.length);
      setLoadError(null);
    } catch (error: any) {
      console.error('Failed to load order history:', error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge className="bg-warning/20 text-warning border-warning/30"><Clock className="w-3 h-3 mr-1" /> Pending</Badge>;
      case 'preparing':
        return <Badge className="bg-primary/20 text-primary border-primary/30"><UtensilsCrossed className="w-3 h-3 mr-1" /> Preparing</Badge>;
      case 'ready':
        return <Badge className="bg-success/20 text-success border-success/30"><CheckCircle className="w-3 h-3 mr-1" /> Ready</Badge>;
      case 'served':
      case 'completed':
        return <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20 hover:text-success"><CheckCircle className="w-3 h-3 mr-1" /> Completed</Badge>;
      case 'cancelled':
        return <Badge className="bg-destructive/20 text-destructive border-destructive/30"><XCircle className="w-3 h-3 mr-1" /> Cancelled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getPaymentStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
      case 'offline':
        return <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20 hover:text-success">Paid</Badge>;
      case 'pending':
        return <Badge className="bg-warning/20 text-warning border-warning/30">Pending</Badge>;
      case 'failed':
        return <Badge className="bg-destructive/20 text-destructive border-destructive/30">Failed</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const formatDate = (date: Date) => {
    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const totalPages = Math.ceil(total / limit);
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-sans text-[1.5rem] font-semibold leading-tight tracking-[-0.015em] text-foreground">Order history</h1>
          <p className="mt-1 text-sm text-muted-foreground">Every food and drink order, newest first.</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Orders</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="preparing">Preparing</SelectItem>
              <SelectItem value="ready">Ready</SelectItem>
              <SelectItem value="served">Served</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            onClick={loadOrders}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {loading && orders.length === 0 ? (
        <LoadingCards count={6} />
      ) : loadError && orders.length === 0 ? (
        <ErrorState message={loadError} onRetry={loadOrders} />
      ) : orders.length === 0 ? (
        statusFilter !== 'all' ? (
          <EmptyState
            icon={Filter}
            title="Nothing with this status"
            body="No orders have this status. Try another filter."
            action={<Button variant="outline" onClick={() => setStatusFilter('all')}>Show all</Button>}
          />
        ) : (
          <EmptyState icon={ReceiptText} title="No food orders yet" body="Orders placed from players' phones or at the counter are listed here." />
        )
      ) : (
        <>
          <div className="w-full">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">
              {orders.map((order, index) => (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="w-full"
                >
                  <Card className="flex h-full w-full flex-col">
                    <CardHeader className="pb-3">
                      <div className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <CardTitle className="text-lg mb-2 truncate">{order.customerName}</CardTitle>
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              {getStatusBadge(order.status)}
                              {getPaymentStatusBadge(order.paymentStatus)}
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-sm text-muted-foreground">
                              <div className="flex items-center gap-1">
                                <Phone className="w-4 h-4 flex-shrink-0" />
                                <span className="truncate">{order.customerPhone}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Calendar className="w-4 h-4 flex-shrink-0" />
                                <span className="truncate">{formatDate(order.createdAt)}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex-shrink-0">
                            <p className="text-xl sm:text-2xl font-bold text-primary">
                              {formatCurrency(order.totalAmount || 0)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0 flex-1 flex flex-col">
                      <div className="space-y-3 flex-1">
                        <div className="bg-secondary/30 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground mb-2">Items</p>
                          <div className="space-y-1.5">
                            {order.items?.map((item: any, idx: number) => (
                              <div key={idx} className="flex items-center justify-between text-sm gap-2">
                                <span className="text-foreground truncate">
                                  {item.quantity}x {item.name}
                                </span>
                                <span className="font-medium text-foreground flex-shrink-0">
                                  {formatCurrency((item.price || 0) * (item.quantity || 1))}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mt-auto">
                          <div className="bg-secondary/30 rounded-lg p-3">
                            <p className="text-xs text-muted-foreground mb-1">Item count</p>
                            <p className="font-semibold text-foreground text-sm">
                              {order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0) || 0} items
                            </p>
                          </div>
                          <div className="bg-secondary/30 rounded-lg p-3">
                            <p className="text-xs text-muted-foreground mb-1">Order</p>
                            <p className="font-semibold text-foreground text-xs font-mono break-all">
                              {order.id.slice(-8)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-4 md:px-6">
              <p className="text-sm text-muted-foreground text-center sm:text-left">
                Showing {offset + 1} to {Math.min(offset + limit, total)} of {total} orders
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOffset(Math.max(0, offset - limit))}
                  disabled={offset === 0 || loading}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Previous</span>
                </Button>
                <span className="text-sm text-muted-foreground px-2">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOffset(Math.min(total - limit, offset + limit))}
                  disabled={offset + limit >= total || loading}
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
