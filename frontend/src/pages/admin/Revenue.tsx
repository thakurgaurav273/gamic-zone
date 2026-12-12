import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { revenueAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { TrendingUp, Download, ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, loadErrorMessage } from "@/components/admin/kit";

export default function Revenue() {
  const { toast } = useToast();
  const [revenueData, setRevenueData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({ totalRevenue: 0, sessionRevenue: 0, orderRevenue: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<'today' | 'week' | 'month' | 'all'>('today');
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    loadData();
  }, [dateFilter]);

  const getDateRange = (filter: 'today' | 'week' | 'month' | 'all') => {
    const now = new Date();
    let start: Date;
    let end = new Date();
    end.setHours(23, 59, 59, 999);

    if (filter === 'today') {
      start = new Date(now);
      start.setHours(0, 0, 0, 0);
    } else if (filter === 'week') {
      start = new Date(now);
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
    } else if (filter === 'month') {
      start = new Date(now);
      start.setMonth(start.getMonth() - 1);
      start.setHours(0, 0, 0, 0);
    } else {
      start = new Date(0);
    }

    const formatDate = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    return {
      startDate: filter === 'all' ? undefined : formatDate(start),
      endDate: filter === 'all' ? undefined : formatDate(end),
    };
  };

  const loadData = async (page = pagination.page) => {
    try {
      setLoading(true);
      const { startDate, endDate } = getDateRange(dateFilter);
      const data = await revenueAPI.getData({
        startDate,
        endDate,
        page,
        limit: pagination.limit,
      });

      setRevenueData(data.data || []);
      setSummary(data.summary || {});
      setPagination(data.pagination || { ...pagination, page });
      setLoadError(null);
    } catch (error: any) {
      console.error('Failed to load revenue data:', error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    if (!exportStartDate || !exportEndDate) {
      toast({
        title: "Date Range Required",
        description: "Please select both start and end dates.",
        variant: "destructive",
      });
      return;
    }

    try {
      setIsExporting(true);
      await revenueAPI.exportData(exportStartDate, exportEndDate);
      toast({
        title: "Success",
        description: "Revenue data exported successfully.",
      });
      setIsExportDialogOpen(false);
      setExportStartDate('');
      setExportEndDate('');
    } catch (error: any) {
      toast({
        title: "Export Error",
        description: error.message || "Failed to export revenue data.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const revenueBreakdown = summary.breakdown || [];
  const dailyData = (summary.trend || []).map((item: any) => {
    const date = new Date(item.date);
    return {
      ...item,
      date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    };
  });



  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-sans text-[1.5rem] font-semibold leading-tight tracking-[-0.015em] text-foreground">Revenue</h1>
          <p className="mt-1 text-sm text-muted-foreground">Money taken for sessions and food, online and cash.</p>
        </div>
        <Dialog open={isExportDialogOpen} onOpenChange={setIsExportDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Export Revenue Data</DialogTitle>
              <DialogDescription>
                Select a date range to export revenue data to CSV format.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="startDate">Start Date</Label>
                  <div className="relative">
                    <Input
                      id="startDate"
                      type="date"
                      value={exportStartDate}
                      onChange={(e) => setExportStartDate(e.target.value)}
                      className="date-input-white"
                    />
                    <Calendar className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endDate">End Date</Label>
                  <div className="relative">
                    <Input
                      id="endDate"
                      type="date"
                      value={exportEndDate}
                      onChange={(e) => setExportEndDate(e.target.value)}
                      className="date-input-white"
                    />
                    <Calendar className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsExportDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleExport} disabled={isExporting}>
                  {isExporting ? (
                    <>
                      <Download className="h-4 w-4 mr-2 animate-spin" />
                      Exporting...
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4 mr-2" />
                      Export
                    </>
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={dateFilter} onValueChange={(v) => {
        setDateFilter(v as any);
        setPagination({ ...pagination, page: 1 });
      }}>
        <TabsList className="grid w-full max-w-md grid-cols-4">
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="week">This week</TabsTrigger>
          <TabsTrigger value="month">This month</TabsTrigger>
          <TabsTrigger value="all">All time</TabsTrigger>
        </TabsList>

        <TabsContent value={dateFilter} className="mt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <Card key={i} className="glass">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-4" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-8 w-32" />
                    <Skeleton className="h-3 w-20 mt-2" />
                  </CardContent>
                </Card>
              ))
            ) : (
              <>
                <Card className="glass">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Total Revenue</CardTitle>
                    <span className="text-primary font-bold text-lg">₹</span>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">₹{summary.totalRevenue?.toLocaleString() || 0}</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {dateFilter === 'today' ? 'Today' : dateFilter === 'week' ? 'Last 7 days' : dateFilter === 'month' ? 'Last 30 days' : 'All time'}
                    </p>
                  </CardContent>
                </Card>

                <Card className="glass">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Session Revenue</CardTitle>
                    <TrendingUp className="h-4 w-4 text-success" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">₹{summary.sessionRevenue?.toLocaleString() || 0}</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {summary.sessionCount || 0} {summary.sessionCount === 1 ? 'session' : 'sessions'}
                    </p>
                  </CardContent>
                </Card>

                <Card className="glass">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Food & Beverages</CardTitle>
                    <TrendingUp className="h-4 w-4 text-accent" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">₹{summary.orderRevenue?.toLocaleString() || 0}</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {summary.orderCount || 0} {summary.orderCount === 1 ? 'order' : 'orders'}
                    </p>
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Card className="glass">
              <CardHeader>
                <CardTitle>Revenue Breakdown</CardTitle>
                <CardDescription>By service category</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {loading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-card/50 border border-border/50">
                        <div className="flex-1 space-y-2">
                          <Skeleton className="h-5 w-32" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                        <Skeleton className="h-6 w-16" />
                      </div>
                    ))
                  ) : revenueBreakdown.length > 0 ? (
                    revenueBreakdown.map((item: any, index: number) => (
                      <motion.div
                        key={item.label}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.1 }}
                        className="flex items-center justify-between p-3 rounded-lg bg-card/50 border border-border/50"
                      >
                        <div className="flex-1">
                          <div className="font-medium text-foreground">{item.label}</div>
                          <div className="text-sm text-muted-foreground">
                            {summary.totalRevenue > 0 ? ((item.amount / summary.totalRevenue) * 100).toFixed(1) : 0}% of total
                          </div>
                        </div>
                        <div className="tabular text-base font-semibold text-foreground">
                          ₹{item.amount.toLocaleString()}
                        </div>
                      </motion.div>
                    ))
                  ) : (
                    <EmptyState compact icon={TrendingUp} title="No paid sessions or orders yet" body={dateFilter === "all" ? "Revenue shows up here once players start paying." : "Nothing paid in this period. Try a longer range."} />
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="glass">
              <CardHeader>
                <CardTitle>Revenue Trend</CardTitle>
                <CardDescription>Daily revenue over time</CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="space-y-6">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex justify-between">
                          <Skeleton className="h-4 w-12" />
                          <Skeleton className="h-4 w-16" />
                        </div>
                        <Skeleton className="h-2 w-full rounded-full" />
                      </div>
                    ))}
                  </div>
                ) : dailyData.length > 0 ? (
                  <div className="space-y-3">
                    {dailyData.map((item: any, index: number) => {
                      const maxRevenue = Math.max(...dailyData.map((d: any) => d.revenue));
                      const percentage = maxRevenue > 0 ? (item.revenue / maxRevenue) * 100 : 0;
                      return (
                        <motion.div
                          key={item.date}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.05 }}
                          className="space-y-1"
                        >
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">{item.date}</span>
                            <span className="font-medium text-foreground">₹{item.revenue.toLocaleString()}</span>
                          </div>
                          <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${percentage}%` }}
                              transition={{ delay: index * 0.05 + 0.2, duration: 0.5 }}
                              className="h-full bg-primary rounded-full"
                            />
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState compact icon={TrendingUp} title="No days to chart yet" body="The daily trend starts with the first paid session." />
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="glass mb-6">
            <CardHeader>
              <CardTitle>Transactions</CardTitle>
              <CardDescription>Daily activity log</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <Skeleton className="h-4 w-28" />
                            <Skeleton className="h-3 w-20" />
                          </div>
                        </TableCell>
                        <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                      </TableRow>
                    ))
                  ) : revenueData.length > 0 ? (
                    revenueData.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium whitespace-nowrap">
                          {new Date(item.date).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={item.type === 'session' ? "bg-primary/10 text-primary" : "bg-accent/10 text-accent"}>
                            {item.type}
                          </Badge>
                        </TableCell>
                        <TableCell>{item.category}</TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{item.customerName}</div>
                            <div className="text-xs text-muted-foreground">{item.customerPhone}</div>
                          </div>
                        </TableCell>
                        <TableCell>{item.description}</TableCell>
                        <TableCell className="font-bold">₹{item.amount.toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={item.paymentMethod === 'Online' ? "text-success border-success" : "text-warning border-warning"}>
                            {item.paymentMethod}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} className="p-0">
                        {loadError ? (
                          <ErrorState compact message={loadError} onRetry={() => loadData()} />
                        ) : (
                          <EmptyState compact icon={TrendingUp} title="No payments in this period" body="Each paid session and food order is listed here with how it was paid." />
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {pagination.pages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-border">
              <div className="text-sm text-muted-foreground">
                Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} transactions
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadData(pagination.page - 1)}
                  disabled={pagination.page === 1 || loading}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, pagination.pages) }, (_, i) => {
                    let pageNum;
                    if (pagination.pages <= 5) {
                      pageNum = i + 1;
                    } else if (pagination.page <= 3) {
                      pageNum = i + 1;
                    } else if (pagination.page >= pagination.pages - 2) {
                      pageNum = pagination.pages - 4 + i;
                    } else {
                      pageNum = pagination.page - 2 + i;
                    }
                    return (
                      <Button
                        key={pageNum}
                        variant={pagination.page === pageNum ? "default" : "outline"}
                        size="sm"
                        onClick={() => loadData(pageNum)}
                        disabled={loading}
                        className="w-10"
                      >
                        {pageNum}
                      </Button>
                    );
                  })}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadData(pagination.page + 1)}
                  disabled={pagination.page === pagination.pages || loading}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div >
  );
}
