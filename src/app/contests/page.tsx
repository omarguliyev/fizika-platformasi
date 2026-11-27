import { ContestsList } from "@/components/contests/contests-list"

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

export default async function ContestsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const division = firstValue(params.division)
  const levelOverride =
    division === "junior" ? "JUNIOR" : division === "senior" ? "SENIOR" : undefined
  return <ContestsList searchParams={searchParams} levelOverride={levelOverride} />
}
