import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Frame shared by every sign-in, sign-up and account-link screen for venue staff. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="px-5 py-5 sm:px-8">
        <Link to="/admin/login" aria-label="Joyrack for venues">
          <Logo size="sm" />
        </Link>
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-5 pb-16 pt-4 sm:pt-0">
        <div className="w-full max-w-[400px]">
          <h1 className="font-display text-[1.6rem] leading-tight font-semibold text-foreground">{title}</h1>
          {subtitle && <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-8 border-t border-border pt-5 text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  action,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
          {label}
        </label>
        {action}
      </div>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        className="pr-11"
        required
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 grid place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={shown ? "Hide password" : "Show password"}
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex gap-2.5 rounded-md border px-3.5 py-3 text-sm leading-relaxed",
        tone === "error" && "border-destructive/40 bg-destructive/10 text-foreground",
        tone === "success" && "border-free/40 bg-free/10 text-foreground",
        tone === "info" && "border-border bg-card text-foreground"
      )}
    >
      <Icon
        className={cn(
          "h-4 w-4 mt-0.5 shrink-0",
          tone === "error" && "text-destructive",
          tone === "success" && "text-free",
          tone === "info" && "text-primary"
        )}
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** "Resend" with a visible countdown, so people don't hammer it. */
export function useCooldown(seconds = 60) {
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  if (left > 0) setTimeout(() => tick((n) => n + 1), 1000);
  return { left, start: () => setUntil(Date.now() + seconds * 1000) };
}

/** Where a signed-in staff member lands. */
export const homeFor = (role: string) => (role === "chef" ? "/chef/orders" : "/admin");
