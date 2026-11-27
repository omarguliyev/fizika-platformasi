import Link from "next/link"

export function CommunityNavLinks() {
  return (
    <div className="community-nav-links">
      <Link href="/users">İstifadəçilər</Link>
      <Link href="/contests">Kontestlər</Link>
    </div>
  )
}
