import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { ResourceBrowser } from "@/components/resources/resource-browser"

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

export default async function ResourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const division = firstValue(params.division)
  const level =
    division === "junior" ? "JUNIOR" : division === "senior" ? "SENIOR" : null

  return (
    <PageShell>
      <PageSection>
        <ResourceBrowser
          level={level}
          title="Resurslar Kitabxanası"
          subtitle="Fizika kitabları, məsələ topluları, mühazirə qeydləri və digər təhsil resursları"
          showSearch
          showResourceType
        />
      </PageSection>
    </PageShell>
  )
}
