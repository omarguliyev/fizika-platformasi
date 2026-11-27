"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOutEverywhere } from "@/components/AuthNav";

const links = [
  { href: "/", label: "Ana səhifə" },
  { href: "/junior", label: "Junior" },
  { href: "/senior", label: "Senior" },
  { href: "/resources", label: "Kitabxana" },
  { href: "/contests", label: "Kontestlər" },
  { href: "/ai-assistant", label: "AI Köməkçi" },
];

export default function MobileMenu({
  userRole,
  username,
}: {
  userRole: "user" | "admin" | null;
  username: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState("");
  const [loggingOut, setLoggingOut] = React.useState(false);

  const isActiveLink = (href: string) => {
    if (href === "/") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Menyu"
        className="md:hidden inline-flex items-center justify-center p-2 text-muted-foreground hover:text-accent transition-colors"
      >
        <svg
          className="w-6 h-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 6h16M4 12h16M4 18h16"
          ></path>
        </svg>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-surface border-b border-border">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <div className="text-sm font-semibold text-foreground">Menyu</div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 text-muted-foreground hover:text-accent transition-colors"
              aria-label="Bağla"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-4 space-y-1">
            {links.map((link) => {
              const active = isActiveLink(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={[
                    "block rounded-lg px-4 py-3 text-sm font-medium transition-colors",
                    active
                      ? "bg-accent/10 text-accent ring-1 ring-inset ring-accent/20"
                      : "text-muted-foreground hover:bg-surface-elevated hover:text-accent",
                  ].join(" ")}
                >
                  {link.label}
                </Link>
              );
            })}
            {userRole ? (
              <>
                {userRole === "user" ? (
                  <Link
                    href="/profile"
                    onClick={() => setOpen(false)}
                    className="block px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-surface-elevated hover:text-accent transition-colors"
                  >
                    {username ?? "Profilim"}
                  </Link>
                ) : (
                  <Link
                    href="/admin"
                    onClick={() => setOpen(false)}
                    className="block px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-surface-elevated hover:text-accent transition-colors"
                  >
                    Admin paneli
                  </Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (loggingOut) return;
                    setLogoutError("");
                    setLoggingOut(true);
                    try {
                      await signOutEverywhere();
                      setOpen(false);
                      router.replace("/");
                      router.refresh();
                    } catch {
                      setLogoutError("Çıxış tamamlanmadı. Yenidən cəhd edin.");
                    } finally {
                      setLoggingOut(false);
                    }
                  }}
                  disabled={loggingOut}
                  className="w-full text-left px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-surface-elevated hover:text-accent transition-colors"
                >
                  {loggingOut ? "Çıxış edilir..." : "Çıxış"}
                </button>
                {logoutError && (
                  <p role="alert" className="px-4 py-2 text-sm text-destructive">
                    {logoutError}
                  </p>
                )}
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="block px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-surface-elevated hover:text-accent transition-colors"
                >
                  Daxil ol
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className="primary-action-link block rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 hover:text-primary-foreground"
                >
                  Qeydiyyatdan keç
                </Link>
              </>
            )}
          </nav>
        </div>
      )}
    </>
  );
}
