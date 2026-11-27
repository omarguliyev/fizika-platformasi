export const RESOURCE_CATEGORY_TAG_PREFIX = "__resource_category__:"

export function normalizeResourceCategories(
  value: unknown,
  fallbackCategory?: unknown,
): string[] {
  const values = Array.isArray(value) && value.length > 0
    ? value
    : typeof fallbackCategory === "string"
      ? [fallbackCategory]
      : []

  return Array.from(
    new Set(
      values
        .filter((category): category is string => typeof category === "string")
        .map((category) => category.trim())
        .filter(Boolean),
    ),
  )
}

export function getResourceCategories(category: unknown, tags: unknown): string[] {
  const categoryTags = Array.isArray(tags)
    ? tags
        .filter(
          (tag): tag is string =>
            typeof tag === "string" && tag.startsWith(RESOURCE_CATEGORY_TAG_PREFIX),
        )
        .map((tag) => tag.slice(RESOURCE_CATEGORY_TAG_PREFIX.length))
    : []

  return normalizeResourceCategories([category, ...categoryTags])
}

export function buildResourceTags(tags: unknown, categories: string[]): string[] {
  const existingTags = Array.isArray(tags)
    ? tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter(
          (tag) => tag && !tag.startsWith(RESOURCE_CATEGORY_TAG_PREFIX),
        )
    : []

  return Array.from(
    new Set([
      ...existingTags,
      ...categories.map((category) => `${RESOURCE_CATEGORY_TAG_PREFIX}${category}`),
    ]),
  )
}
