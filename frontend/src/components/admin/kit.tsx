/**
 * Building blocks for the staff screens (admin + kitchen): page header, panels, and the loading, empty and
 * error states every list needs. One look everywhere, so each page only decides what to say.
 */
import type { ComponentType, ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string }>;

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Small line under the description, e.g. "Updated 12:04" or a live indicator. */
  meta?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-sans text-[1.5rem] font-semibold leading-tight tracking-[-0.015em] text-foreground">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        {meta && <div className="mt-2 text-xs text-muted-foreground">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </header>
  );
}

/** A bordered surface. `title` gives it a header row with optional actions on the right. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  flush,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** No inner padding (tables, lists that run edge to edge). */
  flush?: boolean;
}) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="font-sans text-[0.95rem] font-semibold tracking-normal text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && "p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: IconCmp,
  loading,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: Icon;
  loading?: boolean;
  tone?: "default" | "free" | "busy" | "warning";
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        {IconCmp && <IconCmp className="h-4 w-4 text-muted-foreground" />}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <p
          className={cn(
            "figure mt-2 flex items-center gap-2 text-[1.75rem] leading-none text-foreground",
            tone === "warning" && "text-warning"
          )}
        >
          {/* The station LED: free and busy read from the dot, the figure stays calm */}
          {(tone === "free" || tone === "busy") && <span className={cn("dot", tone === "free" ? "dot-free" : "dot-busy")} aria-hidden />}
          {value}
        </p>
      )}
      {hint && !loading && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Nothing to show yet. Says what will appear here and the one thing to do next.
 * `compact` for inside panels and table bodies.
 */
export function EmptyState({
  icon: IconCmp,
  title,
  body,
  action,
  secondary,
  compact,
  className,
}: {
  icon?: Icon;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  secondary?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "px-4 py-10" : "rounded-lg border border-dashed border-border px-6 py-16",
        className
      )}
    >
      {IconCmp && (
        <div className="mb-4 grid h-11 w-11 place-items-center rounded-lg border border-border bg-raised text-muted-foreground">
          <IconCmp className="h-5 w-5" />
        </div>
      )}
      <p className="text-[0.95rem] font-semibold text-foreground">{title}</p>
      {body && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{body}</p>}
      {(action || secondary) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondary}
        </div>
      )}
    </div>
  );
}

/** Loading failed. Shows what happened and a retry. */
export function ErrorState({
  title = "This didn't load",
  message,
  onRetry,
  compact,
  className,
}: {
  title?: string;
  message?: string | null;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "px-4 py-10" : "rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-14",
        className
      )}
    >
      <div className="mb-4 grid h-11 w-11 place-items-center rounded-lg border border-destructive/30 bg-destructive/10 text-destructive">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <p className="text-[0.95rem] font-semibold text-foreground">{title}</p>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        {message || "Check your connection and try again."}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw />
          Try again
        </Button>
      )}
    </div>
  );
}

/** Placeholder rows for a table or list while it loads. */
export function LoadingRows({ rows = 6, columns = 4, className }: { rows?: number; columns?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-border", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          {Array.from({ length: columns }).map((_, c) => (
            <Skeleton
              key={c}
              className={cn("h-4", c === 0 ? "w-40 flex-none" : "flex-1", c === columns - 1 && "max-w-[96px]")}
              style={{ opacity: 1 - r * 0.1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Placeholder cards in a grid while they load. */
export function LoadingCards({
  count = 6,
  className,
  cardClassName,
}: {
  count?: number;
  className?: string;
  cardClassName?: string;
}) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={cn("rounded-lg border border-border bg-card p-4", cardClassName)}>
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-16 rounded-md" />
          </div>
          <Skeleton className="mt-5 h-7 w-24" />
          <Skeleton className="mt-2 h-3 w-40" />
          <div className="mt-5 flex gap-2">
            <Skeleton className="h-9 flex-1" />
            <Skeleton className="h-9 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Small status label. Tones map to the app's status colours. */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: "free" | "busy" | "warning" | "info" | "muted";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        // Quiet: a neutral surface step; only the words (and an LED dot, when given) carry the tone.
        "inline-flex items-center gap-1.5 rounded-md bg-raised px-2 py-0.5 text-xs font-medium",
        tone === "free" && "text-free",
        tone === "busy" && "text-busy",
        tone === "warning" && "text-warning",
        tone === "info" && "text-foreground",
        tone === "muted" && "text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  );
}

/** "Couldn't load" message for a caught error. */
export const loadErrorMessage = (e: unknown) =>
  e instanceof Error && e.message && !/^HTTP error/.test(e.message) ? e.message : "Check your connection and try again.";
