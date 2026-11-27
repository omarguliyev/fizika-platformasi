import { spawnSync } from "node:child_process"
import { readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const sourcePath = path.join(root, "prisma", "schema.prisma")
const generatedSchemaPath = path.join(
  root,
  "prisma",
  "schema.postgresql.generated.prisma",
)
const keepGeneratedSchema = process.argv.includes("--keep-schema")

function replaceOnce(source, pattern, replacement, description) {
  const globalPattern = new RegExp(
    pattern.source,
    `${pattern.flags.replace("g", "")}g`,
  )
  const matchCount = [...source.matchAll(globalPattern)].length
  if (matchCount !== 1) {
    throw new Error(`Could not uniquely transform Prisma schema: ${description}`)
  }
  return source.replace(pattern, replacement)
}

function addSchemaToModels(source) {
  let count = 0
  const transformed = source.replace(
    /^model ([A-Za-z0-9_]+) \{([\s\S]*?^\})/gm,
    (block) => {
      count += 1
      return block.replace(/^\}$/m, '  @@schema("app_private")\n}')
    },
  )
  if (count === 0) {
    throw new Error("No Prisma models found to generate for PostgreSQL.")
  }
  return transformed
}

const originalSchema = await readFile(sourcePath, "utf8")
let postgresSchema = replaceOnce(
  originalSchema,
  /generator client \{/,
  'generator client {\n  previewFeatures = ["multiSchema"]\n  output = "../node_modules/@prisma/client-postgres"',
  "PostgreSQL client generator",
)
postgresSchema = replaceOnce(
  postgresSchema,
  /provider = "sqlite"/,
  'provider = "postgresql"',
  "PostgreSQL datasource provider",
)
postgresSchema = replaceOnce(
  postgresSchema,
  /url\s*=\s*env\("DATABASE_URL"\)/,
  'url      = env("DATABASE_URL")\n  schemas  = ["app_private"]',
  "private PostgreSQL schema",
)
postgresSchema = replaceOnce(
  postgresSchema,
  /(^model User \{[\s\S]*?)^  attempts\s+TestAttempt\[\]\r?$/m,
  "$1",
  "PostgreSQL User relations",
)
postgresSchema = postgresSchema.replace(
  /(^model TestAttempt \{[\s\S]*?)^  user\s+User\s+@relation\([^\r\n]+\)\r?$/m,
  "$1",
)
postgresSchema = addSchemaToModels(postgresSchema)

const prismaCliPath = fileURLToPath(import.meta.resolve("prisma"))
try {
  await writeFile(generatedSchemaPath, postgresSchema)
  const result = spawnSync(
    process.execPath,
    [prismaCliPath, "generate", "--schema", generatedSchemaPath],
    { cwd: root, stdio: "inherit" },
  )
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`PostgreSQL Prisma client generation exited with ${result.status}.`)
  }
} finally {
  if (!keepGeneratedSchema) {
    await rm(generatedSchemaPath, { force: true })
  }
}
