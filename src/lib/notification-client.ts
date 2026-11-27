export function notifyNotificationsChanged(unreadCount?: number): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent("fizika:notifications-updated", {
      detail: { unreadCount },
    }),
  )
}
