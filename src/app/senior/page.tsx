import Image from "next/image";
import { PageShell } from "@/components/layout/page-shell";
import { PageSection } from "@/components/layout/page-shell";
import { ResourceBrowser } from "@/components/resources/resource-browser";
import { DivisionNavCards } from "@/components/layout/division-nav-cards";

export default function SeniorPage() {
  return (
    <PageShell>
      <PageSection size="xl">
        <div className="mb-8 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-center sm:text-left">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-border bg-white p-2 shadow-sm">
            <Image
              src="/senior-logo.png"
              alt="Senior bölməsinin loqosu"
              width={64}
              height={64}
              className="h-full w-full object-contain"
              priority
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Fizika Platforması — Senior
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              10–11-ci siniflər üçün hazırlıq
            </p>
          </div>
        </div>
        <ResourceBrowser
          level="SENIOR"
          title="Fizika Platforması — Senior"
        />
        <DivisionNavCards division="senior" />
      </PageSection>
    </PageShell>
  );
}
