import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

/** Joyrack wordmark. Swaps to the light-background version automatically outside dark mode. */
export function Logo({ className, size = 'md' }: LogoProps) {
  const sizeClasses = {
    sm: 'h-7',
    md: 'h-9',
    lg: 'h-12',
  };

  return (
    <div className={cn("flex items-center", className)}>
      <img
        src="/joyrack-logo-on-dark.svg"
        alt="Joyrack"
        className={cn("hidden w-auto dark:block", sizeClasses[size])}
      />
      <img
        src="/joyrack-logo-on-light.svg"
        alt="Joyrack"
        className={cn("block w-auto dark:hidden", sizeClasses[size])}
      />
    </div>
  );
}
