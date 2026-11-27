import { PrismaClient as SqlitePrismaClient } from "@prisma/client"
import { PrismaClient as PostgresPrismaClient } from "@prisma/client-postgres"

const globalForPrisma = globalThis as typeof globalThis & {
  sqlitePrisma?: SqlitePrismaClient
  postgresPrisma?: PostgresPrismaClient
}

function getProvider(): "sqlite" | "postgresql" {
  const configuredProvider = process.env.PRISMA_PROVIDER
  if (configuredProvider === "sqlite" || configuredProvider === "postgresql") {
    return configuredProvider
  }
  if (configuredProvider) {
    throw new Error("PRISMA_PROVIDER must be either sqlite or postgresql.")
  }
  if (process.env.VERCEL === "1") {
    return "postgresql"
  }
  return "sqlite"
}

const provider = getProvider()
let cachedClient: object | undefined

function getClient(): object {
  if (cachedClient) {
    return cachedClient
  }

  if (provider === "postgresql") {
    if (!process.env.DATABASE_URL?.trim()) {
      throw new Error(
        "DATABASE_URL is required for PostgreSQL-backed application data on Vercel.",
      )
    }
    cachedClient =
      process.env.NODE_ENV === "production"
        ? new PostgresPrismaClient()
        : (globalForPrisma.postgresPrisma ??= new PostgresPrismaClient())
    return cachedClient
  }

  cachedClient =
    process.env.NODE_ENV === "production"
      ? new SqlitePrismaClient()
      : (globalForPrisma.sqlitePrisma ??= new SqlitePrismaClient())
  return cachedClient
}

const prisma = new Proxy({} as SqlitePrismaClient, {
  get(_target, property) {
    const client = getClient()
    const value = Reflect.get(client, property, client)
    return typeof value === "function" ? value.bind(client) : value
  },
})

export default prisma