export const RESOURCE_BUCKET = "resources"
export const RESOURCE_STORAGE_PREFIX = "educational-pdfs"
export const MAX_RESOURCE_FILE_SIZE = 50 * 1024 * 1024

export function safeResourceFilename(originalName: string): string {
  const lastDot = originalName.lastIndexOf(".")
  const base = lastDot > 0 ? originalName.slice(0, lastDot) : originalName
  const ext = lastDot > 0 ? originalName.slice(lastDot) : ""
  const safeBase = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100)
  return `${safeBase || "file"}${ext.toLowerCase()}`
}

export function isResourceStoragePathForId(path: string, id: string): boolean {
  const prefix = `${RESOURCE_STORAGE_PREFIX}/${id}/`
  if (!path.startsWith(prefix)) return false

  const pathParts = path.slice(prefix.length).split("/")
  return pathParts.every((part) => part.length > 0 && part !== "." && part !== "..")
}
