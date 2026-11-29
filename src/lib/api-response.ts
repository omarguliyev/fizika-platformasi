function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export async function readApiResponse(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    const detail = text.trim().replace(/\s+/g, " ").slice(0, 180)
    if (!response.ok) {
      throw new Error(
        detail
          ? `${detail} (HTTP ${response.status})`
          : `Server returned HTTP ${response.status}.`,
      )
    }
    throw new Error(`Server returned a non-JSON response (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    throw new Error(
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `Request failed with HTTP ${response.status}.`,
    )
  }
  if (!isRecord(payload)) {
    throw new Error("Server returned an invalid response.")
  }
  return payload
}
