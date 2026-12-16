import { useState, useEffect } from "react";
import { StationCard } from "@/components/admin/StationCard";
import { Button } from "@/components/ui/button";
import { sessionsAPI, activitiesAPI, ordersAPI, queueAPI } from "@/lib/api";
import { BillDialog, QuickStartDialog, type WaitingHead } from "@/components/admin/CounterDialogs";
import { useToast } from "@/hooks/use-toast";
import { Link, useNavigate } from "react-router-dom";
import { useWebSocket } from "@/hooks/useWebSocket";
import { UserPlus, UtensilsCrossed } from "lucide-react";
import { ErrorState, EmptyState, LoadingCards, LoadingRows, PageHeader, Panel, StatTile, StatusPill, loadErrorMessage } from "@/components/admin/kit";
import { staffVenue } from "@/lib/venue";
import { cn } from "@/lib/utils";
import { calculateRevenueBreakdown, calculateTotalRevenue } from "@/lib/revenue";
import { Skeleton } from "@/components/ui/skeleton";
import { WalkInModal } from "@/components/admin/WalkInModal";

export default function AdminDashboard() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [stations, setStations] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [activities, setActivities] = useState<any[]>([]);
  const [waiting, setWaiting] = useState<any[]>([]);
  const [quickStart, setQuickStart] = useState<{ id: string; name: string; activityId: string } | null>(null);
  const [billFor, setBillFor] = useState<any | null>(null);

  const { on, isConnected } = useWebSocket({ namespace: 'admin' });

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isConnected) return;

    const handleSessionPaused = (data: any) => {
      setSessions(prevSessions =>
        prevSessions.map(s => {
          if (s.id === data.session_id) {
            return {
              ...s,
              status: 'paused',
              currentPauseStart: data.currentPauseStart ? new Date(data.currentPauseStart) : undefined,
              pauseHistory: data.pauseHistory || s.pauseHistory || [],
            };
          }
          return s;
        })
      );
      loadData();
    };

    const handleSessionResumed = (data: any) => {
      setSessions(prevSessions =>
        prevSessions.map(s => {
          if (s.id === data.session_id) {
            return {
              ...s,
              status: 'active',
              endTime: data.endTime ? new Date(data.endTime) : s.endTime,
              currentPauseStart: undefined,
              totalPausedDuration: data.totalPausedDuration || s.totalPausedDuration || 0,
              pauseHistory: (data.pauseHistory || s.pauseHistory || []).map((p: any) => ({
                ...p,
                startTime: new Date(p.startTime),
                endTime: p.endTime ? new Date(p.endTime) : undefined,
              })),
            };
          }
          return s;
        })
      );
      loadData();
    };

    const handleTimerUpdate = (data: any) => {
      if (data.new_end_time) {
        setSessions(prevSessions =>
          prevSessions.map(s => {
            if (s.id === data.session_id) {
              return {
                ...s,
                endTime: new Date(data.new_end_time),
              };
            }
            return s;
          })
        );
      }
    };

    const cleanupPaused = on('session_paused', handleSessionPaused);
    const cleanupResumed = on('session_resumed', handleSessionResumed);
    const cleanupTimer = on('timer_update', handleTimerUpdate);
    // Anything that changes the floor on another device (player app, second counter, queue) refreshes this one.
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(loadData, 300);
    };
    const floorEvents = ['queue_updated', 'session_ended', 'session_checked_in', 'session_deleted', 'payment_completed', 'booking_created', 'approval_processed', 'pending_approval'];
    const cleanupFloor = floorEvents.map((e) => on(e, refresh));

    return () => {
      cleanupPaused();
      cleanupResumed();
      cleanupTimer();
      cleanupFloor.forEach((c) => c?.());
      clearTimeout(refreshTimer);
    };
  }, [isConnected, on]);

  const loadData = async () => {
    try {
      const [activeSessions, allActivities, allOrders, allSessionsData] = await Promise.all([
        sessionsAPI.getActive(),
        activitiesAPI.getAll(),
        ordersAPI.getAll(200, 0).catch(() => []),
        sessionsAPI.getAll(200, 0).catch(() => ({ sessions: [] })),
      ]);
      setActivities(allActivities || []);
      queueAPI.getWaitingQueue().then((q) => setWaiting(q || [])).catch(() => {});

      const allSessions = (allSessionsData as any).sessions || allSessionsData || [];

      setSessions(allSessions);
      setOrders(allOrders || []);

      const stationsData: any[] = [];
      allActivities.forEach((activity: any) => {
        activity.units?.forEach((unit: any) => {
          const session = activeSessions.find(
            (s: any) => s.unitId === unit.id && (s.status === 'active' || s.status === 'paused')
          );
          stationsData.push({
            id: unit.id,
            name: unit.name,
            type: activity.id,
            activityName: activity.name,
            status: session ? 'occupied' : unit.status === 'maintenance' ? 'maintenance' : 'available',
            currentCustomer: session ? {
              name: session.customerName,
              phone: session.customerPhone,
              startTime: new Date(session.startTime),
            } : undefined,
            rate: activity.baseRate,
            session: session ? {
              ...session,
              startTime: new Date(session.startTime),
              endTime: new Date(session.endTime),
              currentPauseStart: session.currentPauseStart ? new Date(session.currentPauseStart) : undefined,
              pauseHistory: (session.pauseHistory || []).map((p: any) => ({
                ...p,
                startTime: new Date(p.startTime),
                endTime: p.endTime ? new Date(p.endTime) : undefined,
              })),
            } : undefined,
          });
        });
      });

      setStations(stationsData);
      setLoadError(null);
    } catch (error: any) {
      console.error('Failed to load dashboard data:', error);
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handlePause = async (stationId: string) => {
    const session = sessions.find((s: any) => s.unitId === stationId && s.status === 'active');
    if (!session) {
      toast({
        title: "No Active Session",
        description: "No active session found for this station.",
        variant: "destructive",
      });
      return;
    }

    try {
      await sessionsAPI.pause(session.id, undefined, 'admin');
      toast({
        title: "Session Paused",
        description: "The session has been paused.",
      });
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to pause session.",
        variant: "destructive",
      });
    }
  };

  const handleResume = async (stationId: string) => {
    const session = sessions.find((s: any) => s.unitId === stationId && s.status === 'paused');
    if (!session) {
      toast({
        title: "No Paused Session",
        description: "No paused session found for this station.",
        variant: "destructive",
      });
      return;
    }

    try {
      await sessionsAPI.resume(session.id, 'admin');
      toast({
        title: "Session Resumed",
        description: "The session has been resumed.",
      });
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to resume session.",
        variant: "destructive",
      });
    }
  };

  const handleExtend = async (stationId: string) => {
    const session = sessions.find((s: any) => s.unitId === stationId && (s.status === 'active' || s.status === 'paused'));
    if (!session) {
      toast({
        title: "No Session",
        description: "No session found for this station.",
        variant: "destructive",
      });
      return;
    }

    if (session.status === 'paused') {
      toast({
        title: "Cannot Extend",
        description: "Please resume the session before extending.",
        variant: "destructive",
      });
      return;
    }

    try {
      await sessionsAPI.extend(session.id, 30);
      toast({
        title: "Session Extended",
        description: "Added 30 minutes to the session.",
      });
      loadData();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to extend session.",
        variant: "destructive",
      });
    }
  };

  const handleEndSession = (stationId: string) => {
    const station = stations.find((st: any) => st.id === stationId);
    const session = station?.session ?? sessions.find((x: any) => x.unitId === stationId && (x.status === 'active' || x.status === 'paused'));
    if (!session) {
      toast({ title: "Nothing to bill", description: "This station has no running session.", variant: "destructive" });
      loadData();
      return;
    }
    setBillFor({ id: session.id, customerName: session.customerName, unitName: station?.name, paymentStatus: session.paymentStatus });
  };

  /** The person first in line for an activity, if anyone is waiting (they get the next free station). */
  const headFor = (activityId: string): WaitingHead | null => {
    const head = waiting
      .filter((w: any) => w.activityId === activityId && w.status === 'waiting')
      .sort((a: any, b: any) => a.position - b.position)[0];
    if (!head) return null;
    return {
      reservationId: head.reservationId,
      name: head.customerName,
      position: head.position,
      minutes: Math.max(1, Math.round((Date.now() - new Date(head.createdAt).getTime()) / 60000)),
      durationMinutes: head.durationMinutes,
    };
  };

  const handleAssign = (stationId: string) => {
    toast({
      title: "Assign Customer",
      description: "Select a customer from the queue.",
    });
  };

  const todaySessions = sessions.filter((s: any) => {
    if (!s.createdAt) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sessionDate = new Date(s.createdAt);
    sessionDate.setHours(0, 0, 0, 0);
    return sessionDate.getTime() === today.getTime();
  });

  const todayOrders = orders.filter((o: any) => {
    if (!o.createdAt) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const orderDate = new Date(o.createdAt);
    orderDate.setHours(0, 0, 0, 0);
    return orderDate.getTime() === today.getTime();
  });

  const revenueBreakdown = calculateRevenueBreakdown(todaySessions, todayOrders, true);
  const todayRevenue = calculateTotalRevenue(todaySessions, todayOrders, true);

  type Group = { id: string; name: string; units: any[] };
  const groups: Group[] = Object.values(
    stations.reduce((acc: Record<string, { id: string; name: string; units: any[] }>, s: any) => {
      (acc[s.type] ||= { id: s.type, name: s.activityName || s.type, units: [] }).units.push(s);
      return acc;
    }, {} as Record<string, Group>)
  );
  const busyCount = stations.filter((s) => s.status === "occupied").length;
  const freeCount = stations.filter((s) => s.status === "available").length;
  const openOrders = orders.filter((o: any) => ["pending", "preparing", "ready"].includes(o.status));
  const venue = staffVenue();

  const walkInButton = (
    <Button onClick={() => setIsWalkInModalOpen(true)} disabled={stations.length === 0}>
      <UserPlus />
      Add walk-in
    </Button>
  );

  return (
    <div>
      <PageHeader
        title="Overview"
        description={`Every station at ${venue?.name ?? "your venue"}, live.`}
        meta={
          <span className="inline-flex items-center gap-1.5">
            <span className={cn("dot", isConnected ? "dot-free live" : "dot-idle")} />
            {isConnected ? "Live updates on" : "Reconnecting… numbers refresh every 30 seconds"}
          </span>
        }
        actions={walkInButton}
      />

      {loadError && !loading && stations.length === 0 ? (
        <ErrorState message={loadError} onRetry={() => { setLoading(true); loadData(); }} />
      ) : !loading && stations.length === 0 ? (
        <SetupChecklist />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-8">
            <div className="grid grid-cols-3 gap-3">
              <StatTile label="Free now" value={freeCount} tone="free" loading={loading} hint={`of ${stations.length} stations`} />
              <StatTile label="Playing" value={busyCount} loading={loading} />
              <StatTile label="Open food orders" value={openOrders.length} tone={openOrders.length ? "warning" : "default"} loading={loading} />
            </div>

            {loading ? (
              <LoadingCards count={6} />
            ) : (
              groups.map((g) => {
                const free = g.units.filter((u) => u.status === "available").length;
                return (
                  <section key={g.id} aria-labelledby={`grp-${g.id}`}>
                    <div className="mb-3 flex items-baseline justify-between gap-3">
                      <h2 id={`grp-${g.id}`} className="font-sans text-base font-semibold tracking-normal text-foreground">
                        {g.name}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {free} of {g.units.length} free
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {g.units.map((station: any) => (
                        <StationCard
                          key={station.id}
                          station={station}
                          session={station.session}
                          onExtend={() => handleExtend(station.id)}
                          onEndSession={() => handleEndSession(station.id)}
                          onAssign={() => setQuickStart({ id: station.id, name: station.name, activityId: station.type })}
                          nextInLine={headFor(station.type)?.name}
                          onPause={() => handlePause(station.id)}
                          onResume={() => handleResume(station.id)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })
            )}
          </div>

          <aside className="space-y-4">
            <Panel title="Today's revenue" description="Paid sessions and food">
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-8 w-32" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              ) : (
                <>
                  <p className="tabular text-3xl font-semibold tracking-tight text-foreground">
                    ₹{Math.round(todayRevenue).toLocaleString("en-IN")}
                  </p>
                  {revenueBreakdown.filter((b: any) => b.amount > 0).length > 0 ? (
                    <ul className="mt-4 space-y-2 text-sm">
                      {revenueBreakdown
                        .filter((b: any) => b.amount > 0)
                        .map((b: any) => (
                          <li key={b.label} className="flex justify-between gap-3">
                            <span className="truncate text-muted-foreground">{b.label}</span>
                            <span className="tabular font-medium text-foreground">₹{Math.round(b.amount).toLocaleString("en-IN")}</span>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">Nothing paid yet today. It adds up here as sessions and orders are paid.</p>
                  )}
                </>
              )}
            </Panel>

            <Panel
              title="Food orders"
              flush
              actions={
                <Button asChild variant="ghost" size="sm">
                  <Link to="/admin/order-history">All orders</Link>
                </Button>
              }
            >
              {loading ? (
                <LoadingRows rows={3} columns={2} />
              ) : openOrders.length === 0 ? (
                <EmptyState compact icon={UtensilsCrossed} title="No open orders" body="New food orders show up here until they're served." />
              ) : (
                <ul className="divide-y divide-border">
                  {openOrders.slice(0, 6).map((order: any) => (
                    <li key={order.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{order.customerName}</p>
                        <p className="text-xs text-muted-foreground">
                          {order.items?.length || 0} {(order.items?.length || 0) === 1 ? "item" : "items"}, {order.status}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="tabular text-sm font-medium text-foreground">₹{order.totalAmount}</p>
                        <StatusPill tone={order.paymentStatus === "paid" || order.paymentStatus === "offline" ? "free" : "warning"}>
                          {order.paymentStatus === "paid" || order.paymentStatus === "offline" ? "Paid" : "Unpaid"}
                        </StatusPill>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </aside>
        </div>
      )}

      <WalkInModal isOpen={isWalkInModalOpen} onClose={() => setIsWalkInModalOpen(false)} onSuccess={loadData} />
      <QuickStartDialog
        open={!!quickStart}
        onOpenChange={(v) => !v && setQuickStart(null)}
        station={quickStart}
        activity={activities.find((a: any) => a.id === quickStart?.activityId)}
        waitingHead={quickStart ? headFor(quickStart.activityId) : null}
        onDone={(message) => {
          toast({ title: "Started", description: message });
          loadData();
        }}
      />
      <BillDialog open={!!billFor} onOpenChange={(v) => !v && setBillFor(null)} session={billFor} onDone={loadData} />
    </div>
  );
}

/** First run: a brand-new venue has no stations yet. */
function SetupChecklist() {
  const venue = staffVenue();
  const steps = [
    {
      title: "Add your stations and prices",
      body: "Snooker tables, PS5s, racing rigs: each with its rate and how many you have.",
      action: (
        <Button asChild size="sm">
          <Link to="/admin/services">Add stations</Link>
        </Button>
      ),
    },
    {
      title: "Add your food menu",
      body: "Optional. Players order from their phone and the kitchen gets it live.",
      action: (
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/menu">Add menu items</Link>
        </Button>
      ),
    },
    {
      title: "Fill in your venue page",
      body: "Photos, opening hours, phone and WhatsApp, and house rules: what players check before they come over.",
      action: (
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/venue-page">Edit venue page</Link>
        </Button>
      ),
    },
    {
      title: "Invite your team",
      body: "Counter staff run sessions; the kitchen sees food orders. Everyone gets their own sign-in.",
      action: (
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/team">Invite people</Link>
        </Button>
      ),
    },
    {
      title: "Print your QR codes",
      body: "One poster for your entrance and a code for each station, made for you from your stations.",
      action: (
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/venue">Get QR codes</Link>
        </Button>
      ),
    },
  ];
  return (
    <section className="max-w-3xl rounded-lg border border-border bg-card">
      <div className="border-b border-border px-5 py-5 sm:px-6">
        <h2 className="font-sans text-lg font-semibold tracking-normal text-foreground">Set up {venue?.name ?? "your venue"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Five steps and you're taking bookings. Your stations will show up here, live, once they're added.
        </p>
      </div>
      <ol className="divide-y divide-border">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border text-xs font-semibold text-muted-foreground">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">{s.title}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{s.body}</p>
            </div>
            {s.action && <div className="sm:shrink-0">{s.action}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}
