import { ContestsList } from "@/components/contests/contests-list"

export default async function JuniorContestsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  return <ContestsList searchParams={searchParams} levelOverride="JUNIOR" />
}
