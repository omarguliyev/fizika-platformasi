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
    throw new Error("PRISMA_PROVIDER=postgresql is required on Vercel.")
  }
  return "sqlite"
}

const provider = getProvider()
const client: object =
  provider === "postgresql"
    ? process.env.NODE_ENV === "production"
      ? new PostgresPrismaClient()
      : (globalForPrisma.postgresPrisma ??= new PostgresPrismaClient())
    : process.env.NODE_ENV === "production"
      ? new SqlitePrismaClient()
      : (globalForPrisma.sqlitePrisma ??= new SqlitePrismaClient())

const prisma = new Proxy({} as SqlitePrismaClient, {
  get(_target, property) {
    const value = Reflect.get(client, property, client)
    return typeof value === "function" ? value.bind(client) : value
  },
})

export default prisma