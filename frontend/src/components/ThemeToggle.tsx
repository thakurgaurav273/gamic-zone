import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STAFF_PREFIXES = ["/admin", "/chef"];

/**
 * inline: rendered in a page header (customer app).
 * floating (default): bottom-right, only on staff screens; customer pages place it inline.
 */
export function ThemeToggle({ inline = false, className }: { inline?: boolean; className?: string }) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;
  const isStaff = STAFF_PREFIXES.some((p) => pathname.startsWith(p));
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
