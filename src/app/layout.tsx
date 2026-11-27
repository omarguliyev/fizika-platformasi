import { SpeedInsights } from "@vercel/speed-insights/next";
import './globals.css';
import { Inter } from 'next/font/google';
import { ThemeToggle } from "@/components/ThemeToggle";
import Header from "@/components/layout/header";
import Footer from "@/components/layout/footer";
import { PageShell } from "@/components/layout/page-shell";

const inter = Inter({ subsets: ['latin'] });

export const metadata = {
  title: 'Fizika Platforması',
  description: 'Fizika hazırlığı üçün platforma - Azerbaycanın ən yaxşı gənc fizikələri üçün məsələlər, kitablar, yarışlar və süni intellekt dəstəyi.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="az" className={inter.className}>
      <body>
        <ThemeToggle />
        <Header />
        <PageShell>{children}</PageShell>
        <Footer />
      </body>
    </html>
  );
}
