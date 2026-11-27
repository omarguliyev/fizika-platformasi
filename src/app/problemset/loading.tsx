export default function ProblemSetLoading() {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3">
        <div className="h-4 w-3/4 animate-pulse rounded bg-muted"></div>
        <div className="h-10 w-1/2 animate-pulse rounded bg-muted"></div>
      </div>
      <div className="grid gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4 animate-pulse rounded bg-muted/50 py-3">
            <div className="h-4 w-1/4 rounded bg-muted"></div>
            <div className="flex-1 h-4 w-3/4 rounded bg-muted"></div>
          </div>
        ))}
      </div>
    </div>
  )
}
