import * as React from "react"
import { cn } from "@/lib/cn"
import { Section } from "@/components/ui/section"

interface PageShellProps {
  children: React.ReactNode
  className?: string
}

export function PageShell({ children, className }: PageShellProps) {
  return (
    <div className={cn("min-h-screen", className)}>
      <main>{children}</main>
    </div>
  )
}

interface PageSectionProps {
  children: React.ReactNode
  size?: "sm" | "md" | "lg" | "xl"
  className?: string
}

export function PageSection({
  children,
  size = "md",
  className,
}: PageSectionProps) {
  return (
    <Section size={size} className={className}>
      <div className="container">{children}</div>
    </Section>
  )
}
