import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { PrismaClient } from "@prisma/client"

async function main() {
  const prisma = new PrismaClient()

  try {
    const [adminCount, aiSettingsCount] = await Promise.all([
      prisma.admin.count(),
      prisma.aISettings.count(),
    ])
    if (adminCount > 0 && aiSettingsCount > 0) {
      console.log("Production database is initialized; skipping initial seed.")
      return
    }
  } finally {
    await prisma.$disconnect()
  }

  const seedRunner = fileURLToPath(new URL("../node_modules/ts-node/dist/bin.js", import.meta.url))
  const result = spawnSync(process.execPath, [seedRunner, "prisma/seed.ts"], {
    stdio: "inherit",
    env: process.env,
  })

  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`Initial database seeding failed with exit code ${result.status}`)
  }
}

main().catch((error) => {
  console.error("Production database initialization failed:", error)
  process.exitCode = 1
})
