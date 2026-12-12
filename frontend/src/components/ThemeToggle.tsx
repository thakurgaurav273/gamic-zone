import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Staff screens without their own header (sign-in, sign-up, emailed links) get the floating toggle. */
const STAFF_AUTH_PAGES = ["/admin/login", "/admin/signup", "/admin/verify", "/admin/forgot-password", "/admin/reset-password", "/admin/invite", "/admin/confirm-email", "/chef/login"];

/**
 * inline: rendered in a page header (customer app).
 * floating (default): bottom-right, only on staff sign-in screens; layouts and customer pages place it inline.
 */
export function ThemeToggle({ inline = false, className }: { inline?: boolean; className?: string }) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;
  const isStaff = STAFF_AUTH_PAGES.includes(pathname.replace(/\/+$/, ""));
  if (!inline && !isStaff) return null;

  const isDark = theme === "dark" || resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant={inline ? "ghost" : "outline"}
      size="icon"
      className={cn(!inline && "fixed bottom-4 right-4 z-50 bg-card shadow-soft", className)}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
