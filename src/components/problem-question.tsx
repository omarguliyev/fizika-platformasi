"use client"

import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { ProblemSolveForm } from "@/components/ProblemSolveForm"
import { ProblemDetailLayout } from "@/components/problems/problem-detail-layout"

interface ProblemQuestionProps {
  id: string
  question: {
    title: string
    statement: string
    topic: string | null
    subtopic: string | null
    difficulty: string | null
    question_type: string | null
    image_url: string | null
    pdf_url: string | null
    source: string | null
    level: string | null
    source_type: string | null
    source_year: number | null
    source_problem_number: number | null
    created_at: string | null
  }
  choices: { id: string; text: string }[]
  isSolved: boolean
  progressStatus?: string | null
  session: { user: { id: string; role: string } } | null
}

function difficultyLabel(difficulty: string | null | undefined) {
  switch (difficulty) {
    case "easy": return "Asan"
    case "medium": return "Orta"
    case "hard": return "Çətin"
    default: return "Göstərilməyib"
  }
}

function difficultyVariant(difficulty: string | null | undefined) {
  switch (difficulty) {
    case "easy": return "success"
    case "medium": return "warning"
    case "hard": return "destructive"
    default: return "outline"
  }
}

function sourceLabel(sourceType: string | null) {
  switch (sourceType) {
    case "contest": return "Kontest"
    case "past_paper": return "Keçmiş imtahan"
    case "original": return "Original"
    default: return "Göstərilməyib"
  }
}

function questionTypeLabel(questionType: string) {
  switch (questionType) {
    case "multiple_choice": return "Tək seçim"
    case "multiple_select": return "Çoxsaylı seçim"
    case "written": return "Yazılı cavab"
    case "numerical": return "Rəqəmli cavab"
    default: return questionType.replaceAll("_", " ")
  }
}

export function ProblemQuestion({
  id,
  question,
  choices,
  isSolved,
  progressStatus,
  session,
}: ProblemQuestionProps) {
  const [solved, setSolved] = useState(isSolved)
  const sourceDetails = [
    question.source,
    question.source_year?.toString(),
    question.source_problem_number
      ? `Problem ${question.source_problem_number}`
      : null,
  ].filter(Boolean).join(" · ")
  const metadata = [
    question.topic ? { label: "Mövzu", value: question.topic } : null,
    question.subtopic ? { label: "Alt mövzu", value: question.subtopic } : null,
    question.source_type || sourceDetails
      ? { label: "Mənbə", value: sourceDetails || sourceLabel(question.source_type) }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)

  return (
    <ProblemDetailLayout
      title={question.title}
      statement={question.statement}
      imageUrl={question.image_url}
      pdfUrl={question.pdf_url}
      metadata={metadata}
      badges={
        <>
          <Badge variant={difficultyVariant(question.difficulty)} className="text-xs">
            {difficultyLabel(question.difficulty)}
          </Badge>
          {question.level && <Badge variant="outline" className="text-xs">{question.level}</Badge>}
          {question.question_type && (
            <Badge variant="outline" className="text-xs">
              {questionTypeLabel(question.question_type)}
            </Badge>
          )}
          {!solved && progressStatus === "started" && (
            <Badge variant="warning" className="text-xs">
              Cəhd edilib
            </Badge>
          )}
        </>
      }
    >
      <ProblemSolveForm
        questionId={id}
        isSignedIn={Boolean(session)}
        isSolved={solved}
        onSolved={() => setSolved(true)}
        questionType={question.question_type}
        choices={choices}
      />
    </ProblemDetailLayout>
  )
}
