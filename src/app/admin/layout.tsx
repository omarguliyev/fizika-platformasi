"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LogoutButton } from "@/components/AuthNav"
import { BrandLogo } from "@/components/BrandLogo"
import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { cn } from "@/lib/cn"

const adminNavLinks = [
  { href: "/admin", label: "Panel", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1h3m-3-5V9" },
  { href: "/admin/kitabxana", label: "Kitabxana", icon: "M9 12h6m2 0a2 2 0 110-4 2 2 0 010 4zm-6 0a2 2 0 110-4 2 2 0 010 4zm6 4a2 2 0 110-4 2 2 0 010 4zm-6 0a2 2 0 110-4 2 2 0 010 4z" },
  { href: "/admin/questions", label: "Məsələlər", icon: "M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" },
  { href: "/admin/ai-settings", label: "AI Ayarları", icon: "M12 8c4.418 0 8 3.582 8 8s-3.582 8-8 8-8-3.582-8-8 3.582-8 8-8zm0-2C6.477 6 2 10.477 2 16s4.477 10 10 10 10-4.477 10-10S17.523 6 12 6zm0 12c-2.21 0-4-1.79-4-4s1.79-4 4-4 4-1.79 4-4 4z" },
  { href: "/admin/users", label: "İstifadəçilər", icon: "M17 20h5v-2a3 3 0 00-5.3-5.9l3-1.4a2 2 0 01-1.5-3.4V8a3 3 0 00-6 0v-1a3 3 0 01-5.3-5.9l3-1.4a2 2 0 01-1.5-3.4V8a3 3 0 00-6 0v1a3 3 0 006 0zM12 13a3 3 0 110-6 3 3 0 000 6z" },
  { href: "/admin/contests", label: "Kontestlər", icon: "M8 21h8m-4-4v4M7 4h10v4a5 5 0 01-10 0V4zm0 2H4v2a4 4 0 004 4m9-6h3v2a4 4 0 01-4 4" },
  { href: "/admin/past-papers", label: "Keçmiş Məsələlər", icon: "M9 12h6m2 0a2 2 0 110-4 2 2 0 010 4zm-6 0a2 2 0 110-4 2 2 0 010 4zm6 4a2 2 0 110-4 2 2 0 010 4zm-6 0a2 2 0 110-4 2 2 0 010 4z" },
  { href: "/admin/messages", label: "Rəy və mesajlar", icon: "M21 15a4 4 0 01-4 4H7l-4 2V7a4 4 0 014-4h10a4 4 0 014 4v8z" },
  { href: "/admin/messages/send", label: "Mesaj Göndər", icon: "M2 2l6.393 4.262a2 2 0 011.213 2.094l.448 2.887a2 2 0 01-1.788 2.156l-4.877.686a2 2 0 01-2-1.512L.115 7.62a2 2 0 011.788-2.156L4.354 1.628A2 2 0 016.236.46l6.393 4.262a2 2 0 011.213 2.094l.448 2.887a2 2 0 01-1.788 2.156l-4.877.686a2 2 0 01-2-1.512L10.115 7.62a2 2 0 011.788-2.156L12.354 1.628A2 2 0 0114.236.46zM3.88 12.022A2 2 0 014.956 15.16l-2.758.388a2 2 0 01-2-1.512L.448 8.62a2 2 0 011.788-2.156l2.758.388a2 2 0 011.162 1.636zM12.354 5.12l-1.788-1.184a2 2 0 01-2.387 0l-1.788 1.184a2 2 0 01-1.162-1.636l2.758-.388a2 2 0 012 1.512l2.758-.388a2 2 0 011.162 1.636zM7.057 13.09a2 2 0 01-2.576 0L1.414 11.52a2 2 0 011.162-1.636l2.758.388a2 2 0 012 1.512l2.758-.388a2 2 0 011.162 1.636z" },
  { href: "/admin/messages/history", label: "Göndərilmiş Mesajlar", icon: "M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2h7a2 2 0 002-2m0 0V8a2 2 0 012-2h6.18a2 2 0 011.608.808l-1.244 3.812a1 1 0 001.447.43l2.486-.702a2 2 0 012.107.213l2.03 1.624a2 2 0 01.636 2.426l-1.244 3.812a1 1 0 001.447.43l2.486-.702a2 2 0 012.107.213l2.03 1.624a2 2 0 01.636 2.426l-1.244 3.812a1 1 0 001.447.43l2.486-.702a2 2 0 012.107.213l2.03 1.624a2 2 0 01.636 2.426z" },
]

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  return (
    <PageShell className="bg-background">
      <div className="flex h-screen">
        {/* Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:border-r lg:border-border flex-shrink-0">
          <div className="flex flex-col h-full">
            <div className="p-6 border-b border-border">
              <BrandLogo imageClassName="h-8 w-8" showName />
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {adminNavLinks.map((link) => {
                const isActive = pathname === link.href
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                      isActive
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    )}
                  >
                    <svg
                      className="w-5 h-5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth="2"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d={link.icon}
                      />
                    </svg>
                    {link.label}
                  </Link>
                )
              })}
            </nav>
            <div className="p-4 border-t border-border">
              <LogoutButton className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60" />
            </div>
          </div>
        </aside>

        {/* Main content */}
        <div className="flex-1 overflow-y-auto bg-background">
          <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-md">
            <div className="container px-4 py-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-semibold text-foreground">Admin Panel</h1>
              </div>
            </div>
          </header>

          <PageSection size="xl" className="px-4 pb-8">
            <div className="container">{children}</div>
          </PageSection>
        </div>
      </div>
    </PageShell>
  )
}
