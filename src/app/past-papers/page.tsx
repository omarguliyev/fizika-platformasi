import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { SectionHeader, SectionTitle, SectionDescription } from "@/components/ui/section"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import PastPapersBrowser from "@/components/resources/past-papers-browser"
import { PastPapersLogo } from "@/components/resources/past-papers-logo"

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

/**
 * Division-selection landing page for Past Papers.
 * Shown when no `division` query parameter is provided.
 */
function PastPapersSelection() {
  return (
    <PageShell>
      <PageSection size="xl">
        <SectionHeader className="flex flex-col items-center justify-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
          <PastPapersLogo className="h-16 w-16" />
          <div>
            <SectionTitle>Keçmiş Məsələlər</SectionTitle>
            <SectionDescription>
              Fizika olimpiadasının keçmiş imtahan mərhələlərindən seçilmiş məsələlərə
              giriş. Səviyyənizi seçin.
            </SectionDescription>
          </div>
        </SectionHeader>

        <div className="mt-8 grid md:grid-cols-2 gap-8">
          <Card className="hover:bg-surface-elevated transition-colors border border-border">
            <CardHeader className="bg-background/50 pb-4">
              <CardTitle className="text-xl font-bold">Junior Keçmiş Məsələləri</CardTitle>
              <CardDescription>
                8–9-cu siniflər üçün keçmiş fizika olimpiadası imtahanları
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground mb-6">
                Junior səviyyəsinə Aid və "Hər iki səviyyə" olaraq işarələnmiş bütün
                keçmiş imtahanlar burada toplanmışdır.
              </p>
              <div className="flex items-center gap-2">
                <Link
                  href="/past-papers?division=junior"
                  className="Button w-full"
                >
                  <Button variant="default" size="lg" className="w-full">
                    Junior arxivinə keç →
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:bg-surface-elevated transition-colors border border-border">
            <CardHeader className="bg-background/50 pb-4">
              <CardTitle className="text-xl font-bold">Senior Keçmiş Məsələləri</CardTitle>
              <CardDescription>
                10–11-ci siniflər üçün keçmiş fizika olimpiadası imtahanları
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground mb-6">
                Senior səviyyəsinə Aid və "Hər iki səviyyə" olaraq işarələnmiş bütün
                keçmiş imtahanlar burada toplanmışdır.
              </p>
              <div className="flex items-center gap-2">
                <Link
                  href="/past-papers?division=senior"
                  className="Button w-full"
                >
                  <Button variant="default" size="lg" className="w-full">
                    Senior arxivinə keç →
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="mt-12 border-t border-border pt-8">
          <SectionHeader>
            <SectionTitle>Fərqləndirmə</SectionTitle>
            <SectionDescription>
              Keçmiş Məsələlər arxevi Resurslar kitabxanasından fərqlidir. Dərs kitabları
              və münasibətli materiallar Resurslar bölümündə yerləşir; keçmiş imtahan
              mühürləri isə burada saxlınır.
            </SectionDescription>
          </SectionHeader>
        </div>
      </PageSection>
    </PageShell>
  )
}

/**
 * Past Papers archive view for a specific division.
 * Shown when `division=junior` or `division=senior` is provided.
 */
function PastPapersArchive({
  division,
  searchParams,
}: {
  division: "junior" | "senior"
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  return (
    <PastPapersBrowserPage division={division} searchParams={searchParams} />
  )
}

export default async function PastPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const division = firstValue(params.division)

  if (!division) {
    return <PastPapersSelection />
  }

  if (division === "junior" || division === "senior") {
    return <PastPapersArchive division={division} searchParams={searchParams} />
  }

  // Invalid division — fall back safely to the selection page.
  return <PastPapersSelection />
}

/**
 * The actual past-papers archive browser, filtered by division.
 * Reuses the existing filtering UI (year, stage, level, search).
 */
async function PastPapersBrowserPage({
  division,
  searchParams,
}: {
  division: "junior" | "senior"
  searchParams: Promise<{ [key: string]: string | string[] | undefined }
> }) {
  const params = await searchParams
  const level = division === "junior" ? "JUNIOR" : "SENIOR"

  // Override level filter to the selected division (junior → JUNIOR+BOTH, senior → SENIOR+BOTH)
  const levelOverride = level

  return (
    <PageShell>
      <PageSection size="xl">
        <PastPapersBrowser
          levelOverride={levelOverride}
          divisionLabel={division === "junior" ? "Junior" : "Senior"}
        />
      </PageSection>
    </PageShell>
  )
}
