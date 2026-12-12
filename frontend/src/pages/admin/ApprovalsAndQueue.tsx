import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingRows, PageHeader, loadErrorMessage } from "@/components/admin/kit";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { queueAPI, activitiesAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle, XCircle, Clock, Users, RefreshCw, Play } from "lucide-react";
import { formatCurrency } from "@/lib/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function ApprovalsAndQueue() {
  const { toast } = useToast();
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [waitingQueue, setWaitingQueue] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [selectedActivity, setSelectedActivity] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string>("");

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, parseInt(import.meta.env.VITE_DATA_REFRESH_INTERVAL || '5000'));
    return () => clearInterval(interval);
  }, [selectedActivity]);

  const loadData = async () => {
    try {
      const [approvalsData, queueData, activitiesData] = await Promise.all([
        queueAPI.getPendingApprovals(),
        queueAPI.getWaitingQueue(selectedActivity !== "all" ? selectedActivity : undefined),
        activitiesAPI.getAll(),
      ]);
      setPendingApprovals(approvalsData);
      setWaitingQueue(queueData);
      setActivities(activitiesData);
      setLoadError(null);
    } catch (error: any) {
      console.error("Failed to load data:", error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (reservationId: string) => {
    try {
      setApprovingId(reservationId);
      await queueAPI.approveCashPayment(reservationId, selectedUnitId || undefined);
      toast({
        title: "Success",
        description: "Payment approved and session started.",
      });
      setSelectedUnitId("");
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to approve payment.",
        variant: "destructive",
      });
    } finally {
      setApprovingId(null);
    }
  };

  const handleReject = async (reservationId: string) => {
    try {
      await queueAPI.rejectCashPayment(reservationId);
      toast({
        title: "Success",
        description: "Payment rejected.",
      });
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to reject payment.",
        variant: "destructive",
      });
    } finally {
      setRejectingId(null);
    }
  };

  const handleProcessQueue = async (activityId: string) => {
    try {
      await queueAPI.processQueue(activityId);
      toast({
        title: "Success",
        description: "Queue processed.",
      });
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to process queue.",
        variant: "destructive",
      });
    }
  };

  const formatDate = (date: string | Date) => {
    return new Date(date).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <PageHeader
          title="Approvals"
          description="Players who chose to pay cash wait here until you take the money and approve. Approving starts their time."
          meta="Refreshes every few seconds."
          actions={
            <Select value={selectedActivity} onValueChange={setSelectedActivity}>
              <SelectTrigger className="w-[200px]" aria-label="Activity">
                <SelectValue placeholder="All Activities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Activities</SelectItem>
                {activities.map((activity) => (
                  <SelectItem key={activity.id} value={activity.id}>
                    {activity.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        {loadError && pendingApprovals.length === 0 && waitingQueue.length === 0 && !loading && (
          <ErrorState message={loadError} onRetry={loadData} />
        )}

        {/* Pending Approvals */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-base font-semibold tracking-normal">
              <Clock className="w-5 h-5" />
              Cash to collect ({pendingApprovals.length})
            </CardTitle>
            <CardDescription>
              Take the cash at the counter, then approve.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingRows rows={2} columns={3} />
            ) : pendingApprovals.length === 0 ? (
              <EmptyState compact icon={CheckCircle2} title="Nothing to approve" body="Cash bookings show up here as soon as a player chooses to pay at the venue." />
            ) : (
              <div className="space-y-4">
                {pendingApprovals.map((approval) => (
                  <Card key={approval.id} className="border-primary/20">
                    <CardContent className="pt-6">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex-1">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{approval.customerName}</h3>
                            <Badge variant="outline">{approval.customerPhone}</Badge>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm text-muted-foreground">
                            <div>
                              <span className="font-medium">Activity:</span>{" "}
                              {approval.activity?.name || "N/A"}
                            </div>
                            <div>
                              <span className="font-medium">Duration:</span>{" "}
                              {approval.durationMinutes} min
                            </div>
                            <div>
                              <span className="font-medium">Amount:</span>{" "}
                              {formatCurrency(approval.amount)}
                            </div>
                            <div>
                              <span className="font-medium">Requested:</span>{" "}
                              {formatDate(approval.createdAt)}
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            onClick={() => handleApprove(approval.id)}
                            disabled={approvingId === approval.id}
                            size="sm"
                          >
                            <CheckCircle className="w-4 h-4 mr-2" />
                            Approve
                          </Button>
                          <Button
                            onClick={() => setRejectingId(approval.id)}
                            disabled={rejectingId === approval.id}
                            variant="destructive"
                            size="sm"
                          >
                            <XCircle className="w-4 h-4 mr-2" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Waiting Queue */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-base font-semibold tracking-normal">
              <Users className="w-5 h-5" />
              Waiting for a station ({waitingQueue.length})
            </CardTitle>
            <CardDescription>
              First come, first served. Assign the next free station to the top of the list.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingRows rows={2} columns={3} />
            ) : waitingQueue.length === 0 ? (
              <EmptyState compact icon={Users} title="Nobody's waiting" body="Players join this list when every station of their activity is busy." />
            ) : (
              <div className="space-y-4">
                {waitingQueue.map((entry, index) => (
                  <Card key={entry.id} className="border-primary/20">
                    <CardContent className="pt-6">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex-1">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <Badge variant="default" className="text-lg px-3 py-1">
                              #{entry.position}
                            </Badge>
                            <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{entry.customerName}</h3>
                            <Badge variant="outline">{entry.customerPhone}</Badge>
                            <Badge
                              variant={entry.paymentStatus === "paid" ? "default" : "secondary"}
                            >
                              {entry.paymentStatus === "paid" ? "Paid" : "Offline"}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm text-muted-foreground">
                            <div>
                              <span className="font-medium">Activity:</span>{" "}
                              {entry.activity?.name || "N/A"}
                            </div>
                            <div>
                              <span className="font-medium">Duration:</span>{" "}
                              {entry.durationMinutes} min
                            </div>
                            <div>
                              <span className="font-medium">Amount:</span>{" "}
                              {formatCurrency(entry.amount)}
                            </div>
                            <div>
                              <span className="font-medium">Joined:</span>{" "}
                              {formatDate(entry.createdAt)}
                            </div>
                          </div>
                        </div>
                        {entry.activityId && (
                          <Button
                            onClick={() => handleProcessQueue(entry.activityId)}
                            size="sm"
                            variant="outline"
                          >
                            <Play className="w-4 h-4 mr-2" />
                            Process Queue
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Reject Confirmation Dialog */}
        <AlertDialog
          open={!!rejectingId}
          onOpenChange={(open) => {
            // Only close if explicitly closing, prevent flickering
            if (!open && rejectingId) {
              setRejectingId(null);
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reject Payment?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to reject this cash payment? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setRejectingId(null)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (rejectingId) {
                    handleReject(rejectingId);
                  }
                }}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Reject
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}
