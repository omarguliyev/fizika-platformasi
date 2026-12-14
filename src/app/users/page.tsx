import { cookies } from "next/headers"
import Image from "next/image"
import Link from "next/link"
import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { SectionHeader, SectionTitle, SectionDescription } from "@/components/ui/section"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { createClient } from "@/utils/supabase/server"

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  const query = q?.trim().slice(0, 50) ?? ""
  const supabase = createClient(await cookies())
  const { data: users, error } = await supabase
    .from("profiles")
    .select("id, username, avatar_url, xp, created_at")
    .ilike("username", `%${query}%`)
    .order("xp", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(100)
  if (error) {
    console.error("Could not load public user list:", error)
    throw new Error("İstifadəçiləri yükləmək olmadı.", { cause: error })
  }

  return (
    <PageShell className="bg-background">
      <PageSection size="xl">
        <SectionHeader>
          <SectionTitle>İstifadəçilər</SectionTitle>
          <SectionDescription>
            Fizika həvəskarlarını kəşf edin və onların kontest nəticələrinə baxın.
          </SectionDescription>
        </SectionHeader>

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            {query && (
              <p className="font-semibold text-accent">Axtarış: “{query}”</p>
            )}
          </div>
          <form action="/users" className="flex w-full max-w-md gap-2">
            <Label htmlFor="users-search" className="sr-only">
              İstifadəçi adına görə axtar
            </Label>
            <Input
              id="users-search"
              name="q"
              defaultValue={query}
              placeholder="İstifadəçi adını daxil edin"
              className="min-w-0 flex-1"
              aria-label="İstifadəçi adına görə axtar"
            />
            <Button type="submit">Axtar</Button>
          </form>
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-hidden rounded-xl border border-input">
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-border bg-surface-muted px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>İştirakçı</span>
                <span>XP</span>
                <span className="text-right">Profil</span>
              </div>
              <div className="divide-y divide-border">
                {users.map((user, index) => (
                  <Link
                    key={user.id}
                    href={`/users/${encodeURIComponent(user.username ?? "")}`}
                    className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-5 py-4 transition last:border-0 hover:bg-surface-muted/30"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="w-7 shrink-0 text-sm text-muted-foreground">
                        {index + 1}.
                      </span>
                      {user.avatar_url ? (
                        <Image
                          src={user.avatar_url}
                          alt=""
                          width={44}
                          height={44}
                          className="h-11 w-11 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-muted font-semibold text-muted-foreground">
                          {(user.username ?? "İ").slice(0, 1).toLocaleUpperCase("az-AZ")}
                        </span>
                      )}
                      <span className="truncate font-semibold text-foreground">{user.username ?? "İstifadəçi"}</span>
                    </span>
                    <span className="font-semibold text-warning">{user.xp} XP</span>
                    <span className="text-right">
                      <Badge variant="outline">Bax</Badge>
                    </span>
                  </Link>
                ))}
                {users.length === 0 && (
                  <p className="px-5 py-12 text-center text-muted-foreground">
                    {query ? "Bu ada uyğun istifadəçi tapılmadı." : "Hələ qeydiyyatdan keçmiş istifadəçi yoxdur."}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="mt-3 text-sm text-muted-foreground">
          Axtarış nəticələrində ən çox 100 istifadəçi göstərilir.
        </p>
      </PageSection>
    </PageShell>
  )
}
