import { NotificationsInbox } from "@/components/notifications/inbox"

type SearchParams = Promise<{ q?: string; filter?: string }>

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const filter =
    params.filter === "unread" || params.filter === "announcements"
      ? params.filter
      : "all"

  return (
    <NotificationsInbox
      initialSearch={params.q?.trim().slice(0, 100) ?? ""}
      initialFilter={filter}
    />
  )
}
