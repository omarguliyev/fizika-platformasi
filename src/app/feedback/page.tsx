import FeedbackForm from "./feedback-form"

export default function FeedbackPage() {
  return (
    <main className="container mx-auto max-w-2xl px-4 py-16">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Fikrinizi və rəyinizi bizimlə bölüşün
        </h1>
        <p className="mt-3 text-muted-foreground">
          Təklif, arzu və ya platforma ilə bağlı fikirlərinizi bizə yazın.
        </p>
      </div>
      <FeedbackForm />
    </main>
  )
}
