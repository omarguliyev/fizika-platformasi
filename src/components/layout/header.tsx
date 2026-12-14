"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { BrandLogo } from "@/components/BrandLogo";
import { LogoutButton } from "@/components/AuthNav";
import { NotificationBell } from "@/components/notifications/bell";
import MobileMenu from "./mobile-menu";
import { useEffect, useState } from "react";

const ghostButton =
  "text-sm font-medium border border-input bg-background hover:bg-accent hover:text-accent-foreground rounded-md px-3 py-2 transition-colors";
const primaryButton =
  "primary-action-link text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground rounded-md px-4 py-2 transition-colors";

const navLinks = [
  { href: "/", label: "Ana səhifə" },
  { href: "/junior", label: "Junior" },
  { href: "/senior", label: "Senior" },
  { href: "/resources", label: "Kitabxana" },
  { href: "/problems", label: "Məsələ toplusu" },
  { href: "/contests", label: "Kontestlər" },
  { href: "/rankings", label: "Reyting" },
  { href: "/ai-assistant", label: "AI Köməkçi" },
];

interface AppSessionUser {
  id: string;
  email: string | null;
  role: "user" | "admin";
  username: string | null;
  avatarUrl: string | null;
  xp: number;
}

interface HeaderSession {
  user: AppSessionUser;
}

export default function Header() {
  const pathname = usePathname();
  const [session, setSession] = useState<HeaderSession | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unsubscribe = () => {};
    const handleXpUpdated = (event: Event) => {
      const { totalXp } = (event as CustomEvent<{ totalXp?: unknown }>).detail ?? {};
      if (typeof totalXp !== "number") return;
      setSession((current) =>
        current
          ? { ...current, user: { ...current.user, xp: totalXp } }
          : current,
      );
    };
    window.addEventListener("fizika:xp-updated", handleXpUpdated);
    const loadSession = async () => {
      let supabase: ReturnType<typeof createClient>;
      try {
        supabase = createClient();
      } catch {
        setLoaded(true);
        return;
      }
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" && mounted) {
          setSession(null);
          setLoaded(true);
        }
      });
      unsubscribe = () => subscription.unsubscribe();
      try {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!mounted) return;
        if (user && !error) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("id, username, avatar_url, role, xp")
            .eq("id", user.id)
            .maybeSingle();
          setSession({
            user: {
              id: user.id,
              email: user.email ?? null,
              role: profile?.role === "admin" ? "admin" : "user",
              username:
                profile?.username ??
                (typeof user.user_metadata?.username === "string"
                  ? user.user_metadata.username
                  : null),
              avatarUrl: profile?.avatar_url ?? null,
              xp: profile?.xp ?? 0,
            },
          });
        }
      } catch {
        // Session lookup failed — degrade gracefully, stay signed out.
      } finally {
        if (mounted) setLoaded(true);
      }
    };
    void loadSession();
    return () => {
      mounted = false;
      unsubscribe();
      window.removeEventListener("fizika:xp-updated", handleXpUpdated);
    };
  }, []);

  const profile = session?.user?.role === "user" ? session.user : null;
  const isAdmin = session?.user?.role === "admin";
  const isAuthed = !!profile || isAdmin;
  const isLoading = !loaded;

  const isActiveLink = (href: string) => {
    if (href === "/") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/60">
      <div className="container">
        <div className="flex items-center justify-between h-[var(--nav-height)]">
          <BrandLogo imageClassName="h-8 w-8" showName={false} />

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navLinks.map((link) => {
              const active = isActiveLink(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={[
                    "relative rounded-full px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-accent/10 text-accent shadow-sm ring-1 ring-inset ring-accent/20"
                      : "text-muted-foreground hover:bg-surface-elevated hover:text-accent",
                  ].join(" ")}
                >
                  {link.label}
                </Link>
              );
            })}
            <NotificationBell className="ml-[-0.75rem]" />
          </nav>

          <div className="flex items-center gap-3">
            <NotificationBell className="md:hidden" />
            {isLoading ? (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-md border border-border bg-surface text-xs text-muted-foreground w-48">
                <span className="animate-pulse">•••</span>
              </div>
            ) : (
              <>
                {profile && (
                  <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-md border border-border bg-surface text-xs text-muted-foreground">
                    <Link
                      href="/profile"
                      className="font-medium text-foreground hover:text-accent"
                    >
                      {profile.username ?? "Profilim"}
                    </Link>
                    <span className="text-accent">·</span>
                    <span>{profile.xp ?? 0} XP</span>
                  </div>
                )}
                {isAuthed ? (
                  <>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        className="text-sm font-medium text-muted-foreground hover:text-accent transition-colors"
                      >
                        Admin paneli
                      </Link>
                    )}
                    <LogoutButton />
                  </>
                ) : (
                  <>
                    <Link href="/login" className={ghostButton}>
                      Daxil ol
                    </Link>
                    <Link href="/signup" className={primaryButton}>
                      Qeydiyyatdan keç
                    </Link>
                  </>
                )}
              </>
            )}

            <MobileMenu
              userRole={
                loaded
                  ? profile
                    ? "user"
                    : isAdmin
                      ? "admin"
                      : null
                  : null
              }
              username={profile?.username ?? null}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
