import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { LogOut, UtensilsCrossed, Package } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { ordersAPI, authAPI } from "@/lib/api";
import { staffVenue } from "@/lib/venue";
import { cn } from "@/lib/utils";

const NAV = [
  { path: "/chef/orders", label: "Orders", icon: UtensilsCrossed },
  { path: "/chef/inventory", label: "Kitchen stock", icon: Package },
];

/** Kitchen screens: two tabs and the open-order count, readable from across the kitchen. */
export function ChefLayout({ children }: { children?: React.ReactNode }) {
  const [pending, setPending] = useState<number | null>(null);
  const venue = staffVenue();

  useEffect(() => {
    document.documentElement.classList.add("staff-ui");
    return () => document.documentElement.classList.remove("staff-ui");
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      ordersAPI
        .getPendingOrders()
        .then((d) => alive && setPending(d.length || 0))
        .catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const logout = () => {
    authAPI.logout();
    window.location.href = "/chef/login";
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-4 sm:px-6">
          <Logo size="sm" />
          <span className="hidden truncate border-l border-border pl-4 text-sm font-medium text-foreground sm:inline">
            {venue?.name ?? "Kitchen"}
          </span>
          <nav aria-label="Kitchen" className="ml-2 flex items-center gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                    isActive ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-raised hover:text-foreground"
                  )
                }
              >
                <item.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{item.label}</span>
                {item.path === "/chef/orders" && pending ? (
                  <span className="tabular rounded bg-warning px-1.5 text-xs font-semibold text-warning-foreground">{pending}</span>
                ) : null}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle inline />
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">{children || <Outlet />}</main>
    </div>
  );
}
