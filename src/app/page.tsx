import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { BrandLogo } from "@/components/BrandLogo";
import { PageShell } from "@/components/layout/page-shell";
import { ProblemsetLogo } from "@/components/problems/problemset-logo";
import { ContestLogo } from "@/components/contests/contest-logo";
import { PastPapersLogo } from "@/components/resources/past-papers-logo";
import {
  Section,
  SectionHeader,
  SectionTitle,
  SectionDescription,
} from "@/components/ui/section";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function IconWrapper({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex h-14 w-14 items-center justify-center rounded-xl bg-surface-elevated border border-border mb-4", className)}>
      {children}
    </div>
  );
}

function QuickIcon({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-surface-elevated border border-border p-2", className)}>
      {children}
    </div>
  );
}

export default function Home() {
  return (
    <PageShell>
      {/* Hero */}
      <Section
        size="xl"
        className="bg-gradient-to-b from-background via-surface to-surface-elevated border-b border-border pt-24 pb-16 md:pt-32 md:pb-24"
      >
        <div className="container text-center">
          <div className="flex justify-center mb-8">
            <BrandLogo imageClassName="h-12 w-12" showName={false} />
          </div>
          <Badge variant="outline" className="mb-6 inline-block">
            Fizika Olimpiadası
          </Badge>
          <SectionTitle className="text-4xl md:text-5xl lg:text-6xl mb-6 tracking-tight">
            Fizika olimpiadasına hazırlıq platforması
          </SectionTitle>
          <SectionDescription
            className="text-lg md:text-xl mb-10 max-w-2xl mx-auto"
          >
            Fizika üzrə hazırlıq üçün mühazirələr, məsələ topluları, kitabxana və
            süni intellektlə dəstəklənən platforma.
          </SectionDescription>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/junior">
              <Button variant="default" size="lg" className="w-full sm:w-auto shadow-sm">
                Junior bölməsini aç <span aria-hidden="true">→</span>
              </Button>
            </Link>
            <Link href="/senior">
              <Button variant="default" size="lg" className="w-full sm:w-auto">
                Senior bölməsini aç <span aria-hidden="true">→</span>
              </Button>
            </Link>
          </div>
        </div>
      </Section>

      {/* Main destinations */}
      <Section size="xl" className="border-y border-border bg-surface">
        <div className="container">
          <SectionHeader>
            <SectionTitle>Əsas bölmələr</SectionTitle>
            <SectionDescription>
              Platformanın əsas bölmələrinə keçin. Hər bölmə sizə müxtəlif
              imkanlar təqdim edir.
            </SectionDescription>
          </SectionHeader>

          <div className="grid md:grid-cols-3 gap-6">
            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <IconWrapper className="group-hover:border-accent transition-colors">
                  <Image
                    src="/junior-logo.png"
                    alt=""
                    width={48}
                    height={48}
                    className="h-full w-full rounded-lg bg-white object-contain p-1"
                  />
                </IconWrapper>
                <CardTitle className="text-xl">Junior</CardTitle>
                <CardDescription>8–9-cu siniflər</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/junior" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Junior bölməsinə keç
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <IconWrapper className="group-hover:border-accent transition-colors">
                  <Image
                    src="/senior-logo.png"
                    alt=""
                    width={48}
                    height={48}
                    className="h-full w-full rounded-lg bg-white object-contain p-1"
                  />
                </IconWrapper>
                <CardTitle className="text-xl">Senior</CardTitle>
                <CardDescription>10–11-ci siniflər</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/senior" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Senior bölməsinə keç
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <ContestLogo className="mb-4 h-16 w-16" />
                <CardTitle className="text-xl">Kontestlər</CardTitle>
                <CardDescription>Junior və Senior yarışmaları</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/contests" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Kontestlərə bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <ProblemsetLogo className="mb-4 h-16 w-16" />
                <CardTitle className="text-xl">Məsələ toplusu</CardTitle>
                <CardDescription>Bütün paylaşılmış məsələlər</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/problems" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Məsələyə bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <PastPapersLogo className="mb-4 h-16 w-16" />
                <CardTitle className="text-xl">Keçmiş Məsələlər</CardTitle>
                <CardDescription>Junior və Senior imtahan arxivi</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/past-papers" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Arxivə bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="flex flex-col h-full group hover:shadow-md transition-shadow duration-300 border border-border">
              <CardHeader className="pb-3">
                <IconWrapper className="h-16 w-16 group-hover:border-accent transition-colors p-1">
                  <Image
                    src="/library-logo.png"
                    alt="Kitabxana"
                    width={64}
                    height={64}
                    className="h-full w-full rounded-lg object-cover"
                  />
                </IconWrapper>
                <CardTitle className="text-xl">Resurslar Kitabxanası</CardTitle>
                <CardDescription>Kitablar, PDF-lər və materiallar</CardDescription>
              </CardHeader>
              <CardFooter>
                <Link href="/resources" className="Button w-full">
                  <Button variant="default" size="sm" className="w-full">
                    Kitabxanaya keç
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          </div>
        </div>
      </Section>

      {/* Quick access grid */}
      <Section size="xl">
        <div className="container">
          <SectionHeader>

          </SectionHeader>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-6 flex flex-col items-center text-center group hover:shadow-md transition-shadow duration-300">
              <PastPapersLogo className="mb-4 h-14 w-14" />
              <CardTitle className="text-lg">Keçmiş illərin məsələləri</CardTitle>
              <CardDescription className="text-xs">
                Fizika Platformasının arxivindən seçilmiş məsələlər və həllər
              </CardDescription>
              <CardFooter>
                <Link href="/past-papers" className="Button">
                  <Button variant="outline" size="sm">
                    Bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="p-6 flex flex-col items-center text-center group hover:shadow-md transition-shadow duration-300">
              <QuickIcon>
                <Image
                  src="/library-logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-full w-full rounded-lg object-cover"
                />
              </QuickIcon>
              <CardTitle className="text-lg">Kitabxana</CardTitle>
              <CardDescription className="text-xs">
                Fizika kitabları, məsələ topluları və keçmiş suallar
              </CardDescription>
              <CardFooter>
                <Link href="/resources" className="Button">
                  <Button variant="outline" size="sm">
                    Bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="p-6 flex flex-col items-center text-center group hover:shadow-md transition-shadow duration-300">
              <ContestLogo className="mb-4 h-14 w-14" />
              <CardTitle className="text-lg">Kontestlər</CardTitle>
              <CardDescription className="text-xs">
                Məsələni həll edin, iştirakçılarla yarışın və XP qazanın.
              </CardDescription>
              <CardFooter>
                <Link href="/contests" className="Button">
                  <Button variant="outline" size="sm">
                    Kontestlərə bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>

            <Card className="p-6 flex flex-col items-center text-center group hover:shadow-md transition-shadow duration-300">
              <QuickIcon>
                <Image
                  src="/si-logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-full w-full rounded-lg bg-white object-contain p-1"
                />
              </QuickIcon>
              <CardTitle className="text-lg">SI Köməkçi</CardTitle>
              <CardDescription className="text-xs">
                Fizika məsələlərinin həllində süni intellektdən yardım alın
              </CardDescription>
              <CardFooter>
                <Link href="/ai-assistant" className="Button">
                  <Button variant="outline" size="sm">
                    Bax
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
