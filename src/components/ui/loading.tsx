"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

type LoadingVariant = "dots" | "spinner";

interface LoadingProps {
  variant?: LoadingVariant;
  className?: string;
  size?: "sm" | "md" | "lg";
  label?: string;
}

export function Loading({
  variant = "spinner",
  className,
  size = "md",
  label,
}: LoadingProps) {
  const sizeClass =
    size === "sm" ? "h-4 w-4" : size === "lg" ? "h-8 w-8" : "h-6 w-6";

  return (
    <div
      className={cn("flex items-center gap-2", className)}
      role="status"
      aria-label={label || "Yüklənir"}
    >
      {variant === "spinner" ? (
        <svg
          className={cn("animate-spin", sizeClass, "text-muted-foreground")}
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          ></circle>
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.96 7.96 0 004 12H0c0 3.042 1.135 5.824 3 7.938V12a6 6 0 016-6z"
          ></path>
        </svg>
      ) : (
        <div className="flex gap-1">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className={cn(
                "rounded-full bg-muted",
                sizeClass,
                "animate-[1.4s_ease-in-out_alternate-infinite]"
              )}
              style={{ animationDelay: `${i * 200}ms` }}
            ></div>
          ))}
        </div>
      )}
      {label && <span className="text-sm text-muted-foreground">{label}</span>}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

export function EmptyState({
  title,
  description,
  action,
  className,
  icon: Icon,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center py-16 px-6",
        className
      )}
    >
      {Icon ? (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted p-4 mb-4 text-muted-foreground">
          <Icon className="h-8 w-8" aria-hidden="true" />
        </div>
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted p-4 mb-4 text-muted-foreground">
          <svg
            className="h-8 w-8"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1"
              d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            ></path>
          </svg>
        </div>
      )}
      <h3 className="text-lg font-semibold text-foreground mb-2">{title}</h3>
      {description && (
        <p className="text-muted-foreground max-w-sm mb-6">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
