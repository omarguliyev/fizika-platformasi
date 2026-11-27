"use client"

import Image from "next/image"
import { useState, type ReactNode } from "react"
import { ProblemStatement } from "@/components/problems/problem-statement"

export interface ProblemMetadataItem {
  label: string
  value: ReactNode
}

interface ProblemDetailLayoutProps {
  eyebrow?: string
  title: string
  badges?: ReactNode
  statement: string
  imageUrl?: string | null
  pdfUrl?: string | null
  metadata?: ProblemMetadataItem[]
  submissionTitle?: string
  children: ReactNode
}

export function ProblemDetailLayout({
  eyebrow,
  title,
  badges,
  statement,
  imageUrl,
  pdfUrl,
  metadata = [],
  submissionTitle = "Cavabınızı daxil edin",
  children,
}: ProblemDetailLayoutProps) {
  const [imageOpen, setImageOpen] = useState(false)

  return (
    <article className="mx-auto min-w-0 max-w-[88rem]">
      <header className="mb-6 border-b border-border pb-5">
        {eyebrow && (
          <p className="text-sm font-medium text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-1 break-words text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
          {title}
        </h1>
        {badges && <div className="mt-3 flex flex-wrap items-center gap-2">{badges}</div>}
      </header>

      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] xl:gap-10">
        <section aria-label="Məsələnin şərti" className="min-w-0">
          <ProblemStatement statement={statement} />
          {imageUrl && (
            <button
              type="button"
              onClick={() => setImageOpen(true)}
              className="mt-6 block max-w-full cursor-zoom-in border border-border bg-surface-muted p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label="Sual şəklini böyüt"
            >
              <Image
                src={imageUrl}
                alt={`${title} sual şəkli`}
                width={1200}
                height={800}
                unoptimized
                className="max-h-[34rem] max-w-full object-contain"
              />
            </button>
          )}
          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex text-sm font-medium text-accent underline-offset-4 hover:underline"
            >
              PDF-də bax
            </a>
          )}
        </section>

        <aside className="min-w-0 space-y-6 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <section aria-labelledby="problem-submit-heading">
            <h2
              id="problem-submit-heading"
              className="mb-4 text-lg font-semibold tracking-tight text-foreground"
            >
              {submissionTitle}
            </h2>
            {children}
          </section>

          {metadata.length > 0 && (
            <section aria-labelledby="problem-info-heading" className="border-t border-border pt-4">
              <h2
                id="problem-info-heading"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                Məsələ məlumatı
              </h2>
              <dl className="space-y-2 text-sm">
                {metadata.map((item) => (
                  <div
                    key={item.label}
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3"
                  >
                    <dt className="text-muted-foreground">{item.label}</dt>
                    <dd className="break-words text-right font-medium text-foreground">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>
      </div>

      {imageOpen && imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${title} sual şəkli`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setImageOpen(false)}
        >
          <button
            type="button"
            onClick={() => setImageOpen(false)}
            className="absolute right-4 top-4 rounded-md border border-white/30 bg-black/50 px-3 py-2 text-sm text-foreground"
          >
            Bağla
          </button>
          <Image
            src={imageUrl}
            alt={`${title} sual şəkli`}
            width={1600}
            height={1200}
            unoptimized
            className="max-h-[90vh] max-w-[94vw] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </article>
  )
}
