import * as React from "react";
import { cn } from "@/lib/cn";

const variantStyles: Record<string, string> = {
  default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
  secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
  destructive: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
  outline: "text-foreground border-input",
  success: "border-transparent bg-success text-success-foreground hover:bg-success/80",
  warning: "border-transparent bg-warning text-warning-foreground hover:bg-warning/80",
  info: "border-transparent bg-info text-info-foreground hover:bg-info/80",
};

const base =
  "inline-flex items-center border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded-sm";

interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: keyof typeof variantStyles;
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  return (
    <div className={cn(base, variantStyles[variant], className)} {...props} />
  );
}
