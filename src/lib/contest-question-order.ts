type OrderedContestQuestion = {
  question_id: string
  order: number
}

export function sortContestQuestions<T extends OrderedContestQuestion>(
  questions: readonly T[] | null | undefined,
): T[] {
  return [...(questions ?? [])].sort((left, right) => {
    const orderDifference = left.order - right.order
    if (orderDifference !== 0) return orderDifference
    if (left.question_id < right.question_id) return -1
    if (left.question_id > right.question_id) return 1
    return 0
  })
}
