import path from "path"

export function getUploadDirectory() {
  const configuredDirectory = process.env.UPLOAD_DIR?.trim()
  if (configuredDirectory && path.isAbsolute(configuredDirectory)) {
    return configuredDirectory
  }
  return path.join(process.cwd(), "uploads")
}

export function getCommunityUploadDirectory() {
  return path.join(getUploadDirectory(), "community")
}
