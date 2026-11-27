import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import PastPapersBrowser from "@/components/resources/past-papers-browser"

export default function RFOPapersPage() {
  return (
    <PageShell>
      <PageSection size="xl">
        <PastPapersBrowser />
      </PageSection>
    </PageShell>
  )
}
