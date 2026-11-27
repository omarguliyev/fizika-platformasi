import { ContestsList } from "@/components/contests/contests-list"

export default async function SeniorContestsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  return <ContestsList searchParams={searchParams} levelOverride="SENIOR" />
}
