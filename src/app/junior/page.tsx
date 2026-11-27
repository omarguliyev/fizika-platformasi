import Image from "next/image";
import { PageShell } from "@/components/layout/page-shell";
import { PageSection } from "@/components/layout/page-shell";
import { ResourceBrowser } from "@/components/resources/resource-browser";
import { DivisionNavCards } from "@/components/layout/division-nav-cards";

export default function JuniorPage() {
  return (
    <PageShell>
      <PageSection size="xl">
        <div className="mb-8 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-center sm:text-left">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-border bg-white p-2 shadow-sm">
            <Image
              src="/junior-logo.png"
              alt="Junior bölməsinin loqosu"
              width={64}
              height={64}
              className="h-full w-full object-contain"
              priority
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Fizika Platforması — Junior
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              8–9-cu siniflər üçün hazırlıq
            </p>
          </div>
        </div>
        <ResourceBrowser
          level="JUNIOR"
          title="Fizika Platforması — Junior"
        />
        <DivisionNavCards division="junior" />
      </PageSection>
    </PageShell>
  );
}
