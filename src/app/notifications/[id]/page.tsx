import { MessageDetail } from "@/components/notifications/message-detail"

type MessagePageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}

export default async function NotificationMessagePage({
  params,
  searchParams,
}: MessagePageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const returnTo =
    query.returnTo === "/notifications" ||
    query.returnTo?.startsWith("/notifications?")
      ? query.returnTo
      : "/notifications"

  return <MessageDetail notificationId={id} returnTo={returnTo} />
}
