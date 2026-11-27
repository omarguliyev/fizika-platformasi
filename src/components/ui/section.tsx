import * as React from "react"
import { cn } from "@/lib/cn"

const sizeStyles: Record<string, string> = {
  sm: "py-8",
  md: "py-12",
  lg: "py-16",
  xl: "py-20",
}

interface SectionProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: keyof typeof sizeStyles
}

export function Section({
  className,
  size = "md",
  children,
  ...props
}: SectionProps) {
  return (
    <section className={cn(sizeStyles[size], className)} {...props}>
      {children}
    </section>
  )
}

interface SectionHeaderProps extends React.HTMLAttributes<HTMLDivElement> {}
export function SectionHeader({ className, ...props }: SectionHeaderProps) {
  return (
    <div className={cn("text-center max-w-3xl mx-auto mb-12", className)} {...props} />
  )
}

interface SectionTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {}
export function SectionTitle({ className, ...props }: SectionTitleProps) {
  return (
    <h2 className={cn("text-3xl font-bold tracking-tight", className)} {...props} />
  )
}

interface SectionDescriptionProps extends React.HTMLAttributes<HTMLParagraphElement> {}
export function SectionDescription({ className, ...props }: SectionDescriptionProps) {
  return (
    <p className={cn("text-lg text-muted-foreground mt-4", className)} {...props} />
  )
}
