"use client";

import Link from "next/link";
import Image from "next/image";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { ProblemsetLogo } from "@/components/problems/problemset-logo";
import { ContestLogo } from "@/components/contests/contest-logo";
import { PastPapersLogo } from "@/components/resources/past-papers-logo";

interface DivisionNavCardsProps {
  division: "junior" | "senior";
}

export function DivisionNavCards({ division }: DivisionNavCardsProps) {
  const level = division === "junior" ? "JUNIOR" : "SENIOR";
  const cards = [
    {
      href: "/resources",
      title: "Kitabxana",
      description: "Paylaşılmış təhsil resursları kitabxanası",
    },
    {
      href: `/problems?division=${division}`,
      title: "Məsələ toplusu",
      description: "Dərc edilmiş məsələlərə baxın və onları filtrləyin",
    },
    {
      href: `/contests?division=${division}`,
      title: "Kontestlər",
      description: "Fizika kontestlərində iştirak edin və rəqabət aparın",
    },
    {
      href: `/past-papers?division=${division}`,
      title: "Keçmiş Məsələlər",
      description: `${division === "junior" ? "Junior" : "Senior"} keçmiş imtahan arxivi`,
    },
  ];

  return (
    <section className="mt-12 border-t border-border pt-8">
      <h2 className="text-lg font-semibold text-foreground mb-6 tracking-tight">Bölmələr</h2>
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <Link key={card.title} href={card.href}>
            <Card className="hover:bg-surface-elevated transition-colors">
              <CardHeader>
                <div className="flex items-center gap-3">
                  {card.title === "Kitabxana" && (
                    <Image
                      src="/library-logo.png"
                      alt=""
                      width={40}
                      height={40}
                      className="h-10 w-10 rounded-xl border border-border bg-white p-1.5"
                    />
                  )}
                  {card.title === "Məsələ toplusu" && <ProblemsetLogo className="h-10 w-10" />}
                  {card.title === "Kontestlər" && <ContestLogo className="h-10 w-10" />}
                  {card.title === "Keçmiş Məsələlər" && <PastPapersLogo className="h-10 w-10" />}
                  <CardTitle>{card.title}</CardTitle>
                </div>
                <CardDescription>{card.description}</CardDescription>
              </CardHeader>
              <CardContent className="pt-4 text-right">
                <span className="text-xs text-accent font-medium">
                  Aç →
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
