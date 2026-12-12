import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, UtensilsCrossed, Receipt, LogOut, Pause, Users, ArrowLeft, MapPin } from 'lucide-react';
import { ActivityArt, artKindFor } from '@/components/ActivityArt';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { sessionsAPI, loadSessionOrBooking } from '@/lib/api';
import { Session, QRContext } from '@/lib/types';
import { formatDuration } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useTimer } from '@/hooks/useTimer';
import { useWebSocket } from '@/hooks/useWebSocket';
import { WinnerSelectionDialog } from '@/components/WinnerSelectionDialog';
import { useConfirmation } from '@/components/ui/confirmation-dialog';

export default function SessionTimer() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(null);
  const [isExtended, setIsExtended] = useState(false);
  const [loading, setLoading] = useState(true);
  const [winnerDialogOpen, setWinnerDialogOpen] = useState(false);
  const isEndingRef = useRef(false);

  const isPaused = session?.status === 'paused' || !!session?.currentPauseStart;

  const handleDialogWinnerSelected = async () => {
    if (session?.id) {
      try {
        const updatedSession = await sessionsAPI.getById(session.id);
        setSession(updatedSession);
      } catch (error) {
        console.error('Error refreshing session:', error);
      }
    }
  };
  
  const { elapsed, remaining, isActive, formatTime } = useTimer(
    session?.id || null,
    session?.actualStartTime || session?.startTime,
    session?.endTime,
    isPaused,
    session?.currentPauseStart,
    session?.totalPausedDuration
  );

  const { on, isConnected, joinRoom, emit } = useWebSocket({ namespace: 'customer' });

  useEffect(() => {
    const loadSession = async () => {
      const sessionData = location.state?.session || sessionStorage.getItem('currentSession');
      
      if (sessionData) {
        try {
          const parsed = typeof sessionData === 'string' ? JSON.parse(sessionData) : sessionData;
          const sessionId = parsed.id;
          
          if (sessionId) {
            try {
              const freshSession = await loadSessionOrBooking(sessionId);
              
              if (freshSession.status === 'ended' || freshSession.status === 'completed' || freshSession.status === 'cancelled') {
                sessionStorage.removeItem('currentSession');
                toast({
                  title: 'Session Ended',
                  description: 'This session has ended.',
                  variant: 'default',
                });
                navigate('/my-bookings');
                return;
              }
              
              setSession(freshSession);
              sessionStorage.setItem('currentSession', JSON.stringify(freshSession));
            } catch (error: any) {
              if (error.message?.includes('not found') || error.message?.includes('404')) {
                sessionStorage.removeItem('currentSession');
                toast({
                  title: 'Session Not Found',
                  description: 'This session no longer exists.',
                  variant: 'destructive',
                });
                navigate('/my-bookings');
                return;
              }
              
              const parsedSession = parsed;
              parsedSession.startTime = new Date(parsedSession.startTime);
              parsedSession.endTime = new Date(parsedSession.endTime);
              if (parsedSession.currentPauseStart) {
                parsedSession.currentPauseStart = new Date(parsedSession.currentPauseStart);
              }
              if (parsedSession.pauseHistory) {
                parsedSession.pauseHistory = parsedSession.pauseHistory.map((pause: any) => ({
                  ...pause,
                  startTime: new Date(pause.startTime),
                  endTime: pause.endTime ? new Date(pause.endTime) : undefined,
                }));
              }
              if (parsedSession.challengeData) {
                parsedSession.challengeData = {
                  ...parsedSession.challengeData,
                  winnerSelectedAt: parsedSession.challengeData.winnerSelectedAt 
                    ? new Date(parsedSession.challengeData.winnerSelectedAt) 
                    : undefined,
                };
              }
              setSession(parsedSession);
            }
          } else {
            const parsedSession = parsed;
            parsedSession.startTime = new Date(parsedSession.startTime);
            parsedSession.endTime = new Date(parsedSession.endTime);
            if (parsedSession.currentPauseStart) {
              parsedSession.currentPauseStart = new Date(parsedSession.currentPauseStart);
            }
            if (parsedSession.pauseHistory) {
              parsedSession.pauseHistory = parsedSession.pauseHistory.map((pause: any) => ({
                ...pause,
                startTime: new Date(pause.startTime),
                endTime: pause.endTime ? new Date(pause.endTime) : undefined,
              }));
            }
            if (parsedSession.challengeData) {
              parsedSession.challengeData = {
                ...parsedSession.challengeData,
                winnerSelectedAt: parsedSession.challengeData.winnerSelectedAt 
                  ? new Date(parsedSession.challengeData.winnerSelectedAt) 
                  : undefined,
              };
            }
            setSession(parsedSession);
          }
        } catch (e) {
          console.error('Error parsing session:', e);
          sessionStorage.removeItem('currentSession');
          navigate('/');
        }
      } else {
        navigate('/');
      }
      setLoading(false);
    };
    
    loadSession();
  }, [location.state, navigate, toast]);

  // Warn once when 5 minutes are left (used to fire every second)
  const warnedRef = useRef(false);
  useEffect(() => {
    if (remaining > 0 && remaining <= 300 && !warnedRef.current) {
      warnedRef.current = true;
      toast({
        title: '5 minutes left',
        description: 'Add time now to keep your station.',
      });
    }
    if (remaining > 300) warnedRef.current = false;
  }, [remaining, toast]);

  useEffect(() => {
    if (isConnected && session?.id) {
      joinRoom(`session:${session.id}`);
    }
  }, [isConnected, session?.id, joinRoom]);

  useEffect(() => {
    if (!session?.id) return;

    const refreshInterval = setInterval(async () => {
      try {
        const freshSession = await loadSessionOrBooking(session.id);
        
        if (freshSession.status === 'ended' || freshSession.status === 'completed' || freshSession.status === 'cancelled') {
          sessionStorage.removeItem('currentSession');
          setSession(freshSession);
          toast({
            title: 'Session Ended',
            description: 'This session has ended.',
            variant: 'default',
          });
          setTimeout(() => {
            navigate('/my-bookings');
          }, 2000);
          return;
        }
        
        setSession(freshSession);
        sessionStorage.setItem('currentSession', JSON.stringify(freshSession));
      } catch (error: any) {
        if (error.message?.includes('not found') || error.message?.includes('404')) {
          sessionStorage.removeItem('currentSession');
          toast({
            title: 'Session Not Found',
            description: 'This session no longer exists.',
            variant: 'destructive',
          });
          setTimeout(() => {
            navigate('/my-bookings');
          }, 2000);
        }
      }
    }, 30000);

    return () => clearInterval(refreshInterval);
  }, [session?.id, navigate, toast]);

  useEffect(() => {
    if (!isConnected || !session) return;

    const handleTimerUpdate = (data: any) => {
      if (data.session_id === session.id) {
        if (data.new_end_time) {
          setSession(prev => prev ? { ...prev, endTime: new Date(data.new_end_time) } : null);
        }
      }
    };

    const handleQueueRemoved = (data: any) => {
      if (data.type === 'session' && data.sessionId === session.id && !isEndingRef.current) {
        isEndingRef.current = true;
        sessionStorage.removeItem('currentSession');
        toast({
          title: 'Session Ended',
          description: data.message || 'Your session has been ended by admin.',
          variant: 'destructive',
        });
        setTimeout(() => {
          handleSessionEnd();
        }, 1000);
      }
    };

    const handleQueueAssigned = (data: any) => {
      if (data.type === 'session' && data.sessionId === session.id) {
        toast({
          title: 'Session Activated',
          description: data.message || 'Your session has been activated!',
        });
        sessionsAPI.getById(session.id).then(updatedSession => {
          setSession(updatedSession);
        });
      }
    };

    const handleSessionEnded = (data: any) => {
      if (data.session_id === session.id && !isEndingRef.current) {
        isEndingRef.current = true;
        sessionStorage.removeItem('currentSession');
        
        setSession(prev => prev ? {
          ...prev,
          status: 'ended',
          finalAmount: data.finalAmount || prev.finalAmount,
          totalPausedDuration: data.totalPausedDuration || prev.totalPausedDuration,
          actualEndTime: data.actualEndTime ? new Date(data.actualEndTime) : prev.actualEndTime,
        } : null);
        
        toast({
          title: 'Session Ended',
          description: `Session ended. Final amount: ₹${data.finalAmount || session?.finalAmount || 0}`,
        });
        
        setTimeout(() => {
          handleSessionEnd();
        }, 2000);
      }
    };

    const handleChallengeSessionEnded = (data: any) => {
      if (data.session_id === session.id && session.isChallengeSession) {
        setWinnerDialogOpen(true);
      }
    };

    const handleWinnerSelected = (data: any) => {
      if (data.session_id === session.id) {
        sessionsAPI.getById(session.id).then(updatedSession => {
          setSession(updatedSession);
          if (data.winner) {
            setWinnerDialogOpen(false);
          }
        });
      }
    };

    const handleSessionPaused = (data: any) => {
      if (data.session_id === session.id) {
        setSession(prev => prev ? {
          ...prev,
          status: 'paused',
          currentPauseStart: data.currentPauseStart ? new Date(data.currentPauseStart) : undefined,
          pauseHistory: data.pauseHistory || prev.pauseHistory || [],
        } : null);
        
        if (data.pausedBy === 'admin') {
          toast({
            title: 'Session Paused',
            description: data.reason || 'Your session has been paused by admin.',
            variant: 'default',
          });
        }
      }
    };

    const handleSessionResumed = (data: any) => {
      if (data.session_id === session.id) {
        setSession(prev => prev ? {
          ...prev,
          status: 'active',
          endTime: data.endTime ? new Date(data.endTime) : prev.endTime,
          currentPauseStart: undefined,
          totalPausedDuration: data.totalPausedDuration || prev.totalPausedDuration || 0,
          pauseHistory: data.pauseHistory || prev.pauseHistory || [],
        } : null);
        
        if (data.resumedBy === 'admin') {
          toast({
            title: 'Session Resumed',
            description: 'Your session has been resumed by admin.',
            variant: 'default',
          });
        }
      }
    };

    const cleanupTimer = on('timer_update', handleTimerUpdate);
    const cleanupRemoved = on('queue_removed', handleQueueRemoved);
    const cleanupAssigned = on('queue_assigned', handleQueueAssigned);
    const cleanupEnded = on('session_ended', handleSessionEnded);
    const cleanupPaused = on('session_paused', handleSessionPaused);
    const cleanupResumed = on('session_resumed', handleSessionResumed);
    const cleanupChallengeEnded = on('challenge_session_ended', handleChallengeSessionEnded);
    const cleanupWinnerSelected = on('winner_selected', handleWinnerSelected);

    return () => {
      cleanupTimer();
      cleanupRemoved();
      cleanupAssigned();
      cleanupEnded();
      cleanupPaused();
      cleanupResumed();
      cleanupChallengeEnded();
      cleanupWinnerSelected();
    };
  }, [isConnected, session, on, toast]);

  const handleSessionEnd = async () => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;
    
    if (session) {
      try {
        await sessionsAPI.end(session.id);
      } catch (error) {
        console.error('Error ending session:', error);
      }
    }
    sessionStorage.removeItem('currentSession');
    navigate('/');
  };

  const handleExtend = () => {
    navigate('/extend', {
      state: { session, qrContext: session?.qrContext },
    });
  };

  const handleOrderFood = () => {
    navigate('/menu', {
      state: {
        qrContext: session?.qrContext,
        sessionId: session?.id,
      },
    });
  };

  const handleViewReceipt = () => {
    navigate('/receipt', {
      state: { session },
    });
  };

  const handleEndSession = async () => {
    if (isEndingRef.current) return;
    
    confirm({
      title: "End Session Early?",
      description: "Are you sure you want to end your session early? This action cannot be undone.",
      variant: "destructive",
      confirmText: "End Session",
      cancelText: "Cancel",
      onConfirm: async () => {
        if (isEndingRef.current) return;
        isEndingRef.current = true;
        
        if (session) {
          try {
            await sessionsAPI.end(session.id);
          } catch (error) {
            console.error('Error ending session:', error);
            isEndingRef.current = false;
            throw error;
          }
        }
        sessionStorage.removeItem('currentSession');
        toast({
          title: 'Session Ended',
          description: 'Your session has been ended.',
        });
        navigate('/');
      },
    });
  };

  const pausedDuration = session?.currentPauseStart 
    ? Math.round((Date.now() - new Date(session.currentPauseStart).getTime()) / (1000 * 60))
    : 0;

  if (loading || !session) {
    return (
      <div className="min-h-screen gradient-mesh flex items-center justify-center">
        <div className="h-64 w-64 animate-pulse rounded-full border-[10px] border-raised" aria-label="Loading session" />
      </div>
    );
  }

  if (session.status === 'scheduled') {
    return (
      <HeldSession
        session={session}
        onStarted={async () => {
          const fresh = await sessionsAPI.getById(session.id);
          setSession(fresh);
          sessionStorage.setItem('currentSession', JSON.stringify(fresh));
        }}
        onOrderFood={handleOrderFood}
        onReceipt={handleViewReceipt}
        confirmationDialog={<ConfirmationDialog />}
      />
    );
  }

  const isLowTime = remaining < 300; // Less than 5 minutes
  const timeDisplay = formatTime(remaining);
  const totalSecs = Math.max(1, remaining + elapsed);
  const progress = Math.min(1, Math.max(0, remaining / totalSecs));
  const activityLabel = String((session as any).activityName || session.activityId || 'Session')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase());
  const unitLabel = (session as any).unitName || (session as any).unit?.name;
  const endsAt = session.endTime
    ? new Date(session.endTime).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    : null;
  const state = isPaused ? 'paused' : isLowTime ? 'low' : 'live';

  // Ring geometry
  const R = 116;
  const C = 2 * Math.PI * R;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      {/* Ambient key art behind everything, heavily dimmed */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[55vh] opacity-60" aria-hidden>
        <ActivityArt kind={artKindFor(session.activityId, activityLabel)} />
        <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/70 to-background" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-8 pt-4 lg:grid lg:min-h-[calc(100vh-4rem)] lg:max-w-5xl lg:grid-cols-2 lg:items-center lg:gap-16 lg:px-8 lg:py-12">
        <div>
        <div className="flex items-center justify-between lg:justify-center">
          <Button variant="ghost" size="icon" aria-label="Home" className="-ml-2 lg:hidden" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <span
            className={cn(
              'chip',
              state === 'paused' && 'bg-warning/15 text-warning',
              state === 'low' && 'bg-accent/15 text-accent',
              state === 'live' && 'bg-free/15 text-free',
            )}
          >
            <span className={cn('dot', state === 'live' ? 'dot-free live' : state === 'low' ? 'bg-accent' : 'bg-warning')} aria-hidden />
            {state === 'paused' ? 'Paused' : state === 'low' ? 'Ending soon' : 'Playing'}
          </span>
          <span className="w-10 lg:hidden" />
        </div>

        <header className="mt-4 text-center">
          <h1 className="font-display text-xl font-bold text-foreground">{activityLabel}</h1>
          {unitLabel && <p className="text-sm text-muted-foreground">{unitLabel}</p>}
        </header>

        {/* Countdown ring */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="relative mx-auto mt-6 aspect-square w-full max-w-[18rem] lg:max-w-[22rem]"
          role="timer"
          aria-live="off"
          aria-label={`${timeDisplay} remaining`}
        >
          <svg viewBox="0 0 260 260" className="h-full w-full -rotate-90">
            <circle cx="130" cy="130" r={R} fill="none" stroke="hsl(var(--raised))" strokeWidth="10" />
            <circle
              cx="130"
              cy="130"
              r={R}
              fill="none"
              stroke={state === 'live' ? 'hsl(var(--primary))' : state === 'low' ? 'hsl(var(--accent))' : 'hsl(var(--warning))'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - progress)}
              style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">{isPaused ? 'Paused at' : 'Time left'}</span>
            <span
              className={cn(
                'tabular font-sans text-[3.6rem] font-semibold leading-none tracking-[-0.04em]',
                state === 'low' ? 'text-accent' : 'text-foreground',
              )}
            >
              {timeDisplay}
            </span>
            {endsAt && !isPaused && <span className="tabular mt-2 text-sm text-muted-foreground">Ends {endsAt}</span>}
            {isPaused && pausedDuration > 0 && (
              <span className="mt-2 text-sm text-warning">Paused for {formatDuration(pausedDuration)}</span>
            )}
          </div>
        </motion.div>
        </div>

        <div className="flex flex-1 flex-col">
          <div className="hidden lg:block">
            <h2 className="font-display text-2xl font-bold text-foreground">Need more time?</h2>
            <p className="mt-1 text-muted-foreground">Add time to keep {unitLabel || 'your station'}, or order food to your seat.</p>
          </div>

        {session.isChallengeSession && session.challengeData && (
          <div className="mt-6 flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-sm">
            <Users className="h-4 w-4 shrink-0 text-primary" />
            <p className="min-w-0">
              <span className="font-semibold text-foreground">Loser pays. </span>
              <span className="text-muted-foreground">{session.challengeData.players?.map((p: any) => p.name).join(' vs ')}</span>
            </p>
          </div>
        )}

        {isPaused && (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm">
            <Pause className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p className="text-foreground">
              Your clock is stopped. Ask the staff at the counter to resume it.
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="mt-auto space-y-3 pt-8 lg:mt-6 lg:pt-0">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExtend}
              disabled={isPaused}
              className={cn(
                'flex flex-col items-start gap-6 rounded-3xl p-4 lg:p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50',
                state === 'low' ? 'bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground',
              )}
            >
              <Plus className="h-6 w-6" />
              <span>
                <span className="block font-display text-base font-bold">Add time</span>
                <span className="block text-xs opacity-75">Keep this station</span>
              </span>
            </button>
            <button
              type="button"
              onClick={handleOrderFood}
              className="flex flex-col items-start gap-6 rounded-3xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <UtensilsCrossed className="h-6 w-6 text-accent" />
              <span>
                <span className="block font-display text-base font-bold text-foreground">Order food</span>
                <span className="block text-xs text-muted-foreground">Brought to you</span>
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" size="lg" className="rounded-2xl" onClick={handleViewReceipt}>
              <Receipt />
              Receipt
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="rounded-2xl text-destructive hover:text-destructive"
              onClick={handleEndSession}
            >
              <LogOut />
              End early
            </Button>
          </div>

          <p className="tabular pt-1 text-center text-xs text-muted-foreground">
            Started {new Date(session.startTime).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
            {session.totalPausedDuration && session.totalPausedDuration > 0
              ? `, ${formatDuration(session.totalPausedDuration)} on break`
              : ''}
          </p>
        </div>
        </div>
      </div>

      {session?.isChallengeSession && session.challengeData && (
        <WinnerSelectionDialog
          open={winnerDialogOpen}
          onOpenChange={setWinnerDialogOpen}
          sessionId={session.id}
          players={session.challengeData.players || []}
          currentPlayerName={session.customerName}
          winner={session.challengeData.winner}
          onWinnerSelected={handleDialogWinnerSelected}
          variant="user"
        />
      )}
      <ConfirmationDialog />
    </div>
  );
}

/**
 * Booked away from the venue and paid: the station is held, the clock hasn't started.
 * Starts on "I'm here", or automatically when the hold runs out.
 */
function HeldSession({
  session,
  onStarted,
  onOrderFood,
  onReceipt,
  confirmationDialog,
}: {
  session: any;
  onStarted: () => Promise<void>;
  onOrderFood: () => void;
  onReceipt: () => void;
  confirmationDialog: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [now, setNow] = useState(Date.now());
  const [starting, setStarting] = useState(false);
  const refreshedAtZero = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const deadline = new Date(session.checkInBy || session.startTime).getTime();
  const left = Math.max(0, deadline - now);
  const mins = Math.floor(left / 60000);
  const secs = Math.floor((left % 60000) / 1000);
  const deadlineLabel = new Date(deadline).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const duration = session.durationMinutes ?? session.duration;
  const activityLabel = String(session.activityName || session.activityId || 'Your station')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (l: string) => l.toUpperCase());

  // The server auto-starts at the deadline; pick that up straight away.
  useEffect(() => {
    if (left === 0 && !refreshedAtZero.current) {
      refreshedAtZero.current = true;
      const t = setTimeout(() => onStarted().catch(() => undefined), 3000);
      return () => clearTimeout(t);
    }
  }, [left, onStarted]);

  const checkIn = async () => {
    setStarting(true);
    try {
      await sessionsAPI.checkIn(session.id);
      await onStarted();
      toast({ title: 'Your time has started', description: `Enjoy your ${formatDuration(duration)}.` });
    } catch (error: any) {
      toast({ title: "Couldn't start your time", description: error.message || 'Ask the staff at the counter.', variant: 'destructive' });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[55vh] opacity-50" aria-hidden>
        <ActivityArt kind={artKindFor(session.activityId, activityLabel)} />
        <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/75 to-background" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-8 pt-4 lg:min-h-[calc(100vh-4rem)] lg:justify-center">
        <div className="flex items-center justify-between lg:hidden">
          <Button variant="ghost" size="icon" aria-label="Home" className="-ml-2" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <span className="chip bg-primary/15 text-primary">
            <span className="dot bg-primary" aria-hidden />
            Held for you
          </span>
          <span className="w-10" />
        </div>

        <header className="mt-6 text-center">
          <span className="chip mb-3 hidden bg-primary/15 text-primary lg:inline-flex">
            <span className="dot bg-primary" aria-hidden />
            Held for you
          </span>
          <h1 className="font-display text-2xl font-bold text-foreground">{activityLabel}</h1>
          {session.unitName && <p className="mt-1 text-muted-foreground">{session.unitName} is yours</p>}
        </header>

        <section className="mt-8 rounded-3xl border border-border bg-card p-6 text-center shadow-soft" aria-live="polite">
          <p className="text-sm text-muted-foreground">Your time starts automatically in</p>
          <p className="tabular mt-1 font-sans text-[3.4rem] font-semibold leading-none tracking-[-0.04em] text-foreground">
            {mins}:{String(secs).padStart(2, '0')}
          </p>
          <p className="tabular mt-3 text-sm text-muted-foreground">at {deadlineLabel}, or as soon as you check in</p>
        </section>

        <div className="mt-6 space-y-3">
          <Button size="lg" className="h-14 w-full rounded-2xl text-base" onClick={checkIn} disabled={starting}>
            <MapPin />
            {starting ? 'Starting…' : "I'm here, start my time"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Tap this at the venue. You'll get the full {formatDuration(duration)} from the moment you start.
          </p>
        </div>

        <div className="mt-auto grid grid-cols-2 gap-3 pt-10 lg:mt-10 lg:pt-0">
          <Button variant="outline" size="lg" onClick={onOrderFood}>
            <UtensilsCrossed />
            Order food
          </Button>
          <Button variant="outline" size="lg" onClick={onReceipt}>
            <Receipt />
            Receipt
          </Button>
        </div>
      </div>
      {confirmationDialog}
    </div>
  );
}
