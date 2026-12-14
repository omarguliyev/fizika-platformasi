import Link from "next/link";
import Image from "next/image";

export default function Footer() {
  return (
    <footer className="border-t border-border bg-surface mt-auto">
      <div className="container py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          <div className="col-span-1 md:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2 mb-4">
              <Image
                src="/atom-logo.png"
                alt="Fizika Platforması atom loqosu"
                width={32}
                height={32}
                className="rounded-md bg-white object-contain p-1"
              />
              <span className="font-semibold text-foreground">Fizika Platforması</span>
            </Link>
            <p className="text-sm text-muted-foreground">
              Azərbaycanın gənc fizikələri üçün olimpiadaya hazırlıq platforması.
            </p>
            <Link
              href="/feedback"
              className="primary-action-link mt-4 inline-flex h-10 min-w-64 items-center justify-center whitespace-nowrap rounded-md bg-black px-8 text-sm font-medium text-white transition-colors hover:bg-neutral-900 hover:text-white"
            >
              Fikir və rəylərinizi bildirin
            </Link>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-4 tracking-tight">Bölmələr</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link href="/junior" className="hover:text-accent transition-colors">
                  Junior (8–9 sinif)
                </Link>
              </li>
              <li>
                <Link href="/senior" className="hover:text-accent transition-colors">
                  Senior (10–11 sinif)
                </Link>
              </li>
              <li>
                <Link href="/resources" className="hover:text-accent transition-colors">
                  Kitabxana
                </Link>
              </li>
              <li>
                <Link href="/past-papers" className="hover:text-accent transition-colors">
                  Keçmiş Məsələlər
                </Link>
              </li>
              <li>
                <Link href="/contests" className="hover:text-accent transition-colors">
                  Kontestlər
                </Link>
              </li>
              <li>
                <Link href="/ai-assistant" className="hover:text-accent transition-colors">
                  AI Köməkçi
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-4 tracking-tight">İstifadəçilər üçün</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link href="/profile" className="hover:text-accent transition-colors">
                  Profilim
                </Link>
              </li>
              <li>
                <Link href="/users" className="hover:text-accent transition-colors">
                  İstifadəçi siyahısı
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-4 tracking-tight">Əlaqə</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href="https://mail.google.com/mail/?view=cm&fs=1&to=adminfizika%40gmail.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-accent transition-colors"
                >
                  adminfizika@gmail.com
                </Link>
              </li>
              <li>
                <a
                  href="https://www.instagram.com/adminfizika/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-accent transition-colors"
                >
                  @adminfizika
                </a>
              </li>
              <li>Bakı, Azərbaycan</li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
