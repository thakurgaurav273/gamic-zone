import { useEffect, useState, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  LayoutGrid,
  Users,
  Timer,
  ClipboardCheck,
  History,
  ReceiptText,
  TrendingUp,
  Gamepad2,
  UtensilsCrossed,
  Package,
  UserPlus,
  QrCode,
  UserCircle,
  LogOut,
  Menu,
  X, Store } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { queueAPI, authAPI } from "@/lib/api";
import { staffVenue } from "@/lib/venue";
import { cn } from "@/lib/utils";

type NavItem = { path: string; label: string; icon: ComponentType<{ className?: string }>; adminOnly?: boolean; end?: boolean };

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Floor",
    items: [
      { path: "/admin", label: "Overview", icon: LayoutGrid, end: true },
      { path: "/admin/sessions", label: "Sessions", icon: Timer },
      { path: "/admin/queue", label: "Queue", icon: Users },
      { path: "/admin/approvals-queue", label: "Approvals", icon: ClipboardCheck },
    ],
  },
  {
    heading: "Records",
    items: [
      { path: "/admin/session-history", label: "Session history", icon: History },
      { path: "/admin/order-history", label: "Order history", icon: ReceiptText },
      { path: "/admin/revenue", label: "Revenue", icon: TrendingUp },
    ],
  },
  {
    heading: "Setup",
    items: [
      { path: "/admin/services", label: "Stations & pricing", icon: Gamepad2 },
      { path: "/admin/menu", label: "Food menu", icon: UtensilsCrossed },
      { path: "/admin/inventory", label: "Inventory", icon: Package },
      { path: "/admin/venue-page", label: "Venue page", icon: Store, adminOnly: true },
      { path: "/admin/venue", label: "Venue & QR codes", icon: QrCode, adminOnly: true },
      { path: "/admin/team", label: "Team", icon: UserPlus, adminOnly: true },
    ],
  },
];

const ROLE_LABEL: Record<string, string> = { admin: "Admin", staff: "Staff", chef: "Kitchen" };

interface Me {
  name: string;
  role: string;
  email: string | null;
  username: string;
}

function useLiveStats() {
  const [stats, setStats] = useState<{ activeNow: number; todayRevenue: number; servedToday: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      queueAPI
        .getStats()
        .then((d) => alive && setStats({ activeNow: d.activeNow || 0, todayRevenue: d.todayRevenue || 0, servedToday: d.servedToday || 0 }))
        .catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return stats;
}

function NavList({ role, onNavigate }: { role: string | null; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin" className="space-y-6">
      {NAV.map((group) => (
        <div key={group.heading}>
          <p className="px-3 pb-1.5 text-[0.7rem] font-medium text-muted-foreground/80">{group.heading}</p>
          <ul className="space-y-0.5">
            {group.items
              .filter((i) => !i.adminOnly || role === "admin")
              .map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "group flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                        isActive
                          ? "bg-primary/10 font-medium text-foreground shadow-[inset_2px_0_0_hsl(var(--primary))]"
                          : "text-muted-foreground hover:bg-raised hover:text-foreground"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserBlock({ me, onNavigate }: { me: Me | null; onNavigate?: () => void }) {
  const logout = () => {
    authAPI.logout();
    window.location.href = "/admin/login";
  };
  return (
    <div className="border-t border-border pt-3">
      <Link
        to="/admin/account"
        onClick={onNavigate}
        className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-raised"
        aria-label="Your account"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-raised text-xs font-semibold text-foreground">
          {me ? me.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") : <UserCircle className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          {me ? (
            <>
              <span className="block truncate text-sm font-medium text-foreground">{me.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{ROLE_LABEL[me.role] ?? me.role}</span>
            </>
          ) : (
            <>
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="mt-1.5 h-3 w-12" />
            </>
          )}
        </span>
      </Link>
      <div className="mt-1 flex items-center gap-1 px-1">
        <Button variant="ghost" size="sm" className="flex-1 justify-start text-muted-foreground" onClick={logout}>
          <LogOut />
          Sign out
        </Button>
        <ThemeToggle inline />
      </div>
    </div>
  );
}

function LiveStrip({ stats }: { stats: ReturnType<typeof useLiveStats> }) {
  const items = [
    { label: "Playing now", value: stats?.activeNow },
    { label: "Today", value: stats ? `₹${stats.todayRevenue.toLocaleString("en-IN")}` : undefined },
    { label: "Served today", value: stats?.servedToday },
  ];
  return (
    <dl className="flex items-center gap-5 sm:gap-7">
      {items.map((i) => (
        <div key={i.label} className="flex items-baseline gap-2">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="tabular text-sm font-semibold text-foreground">
            {i.value === undefined ? <Skeleton className="inline-block h-3.5 w-8 align-middle" /> : i.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AdminLayout({ children }: { children?: React.ReactNode }) {
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const stats = useLiveStats();
  const venue = staffVenue();

  useEffect(() => {
    document.documentElement.classList.add("staff-ui");
    document.title = `${staffVenue()?.name ?? "Venue"} | Joyrack admin`;
    return () => document.documentElement.classList.remove("staff-ui");
  }, []);

  useEffect(() => {
    authAPI.getProfile().then((p) => setMe(p)).catch(() => {});
  }, []);

  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);

  const brand = (
    <div className="px-3">
      <Link to="/admin" aria-label="Overview" className="inline-block">
        <Logo size="sm" />
      </Link>
      <p className="mt-3 truncate text-sm font-medium text-foreground" title={venue?.name}>
        {venue?.name ?? "Your venue"}
      </p>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Sidebar, desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border bg-card/60 px-3 pb-3 pt-5 lg:flex">
        {brand}
        <div className="mt-6 flex-1 overflow-y-auto">
          <NavList role={me?.role ?? null} />
        </div>
        <UserBlock me={me} />
      </aside>

      {/* Drawer, mobile */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-background/70 backdrop-blur-sm" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] flex-col border-r border-border bg-card px-3 pb-3 pt-5 shadow-xl">
            <div className="flex items-start justify-between">
              {brand}
              <Button variant="ghost" size="icon" onClick={() => setDrawer(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="mt-6 flex-1 overflow-y-auto">
              <NavList role={me?.role ?? null} onNavigate={() => setDrawer(false)} />
            </div>
            <UserBlock me={me} onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </Button>
            <span className="truncate text-sm font-medium text-foreground lg:hidden">{venue?.name ?? "Joyrack"}</span>
            <div className="ml-auto hidden sm:block">
              <LiveStrip stats={stats} />
            </div>
          </div>
          <div className="border-t border-border px-4 py-2 sm:hidden">
            <LiveStrip stats={stats} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">{children || <Outlet />}</main>
      </div>
    </div>
  );
}
