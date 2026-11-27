import Image from "next/image"

import { cn } from "@/lib/cn"

export function ContestLogo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-xl",
        className,
      )}
    >
      <Image
        src="/contest-logo.png"
        alt=""
        width={768}
        height={768}
        className="h-full w-full object-contain"
      />
    </span>
  )
}
