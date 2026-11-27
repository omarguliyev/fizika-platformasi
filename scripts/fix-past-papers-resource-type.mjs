import { PrismaClient } from '@prisma/client'

/**
 * One-time data fix: past papers were being stored with resource_type=PDF
 * (added via /admin/kitabxana or /admin/resources pages instead of the
 * dedicated /admin/past-papers page). This updates any PDF-type resource
 * that has past-paper characteristics (year and/or stage set) to
 * resource_type=PAST_PAPER so they are:
 *   - excluded from /resources (kitabxana) via neq("resource_type", "PAST_PAPER")
 *   - included in /past-papers via eq("resource_type", "PAST_PAPER")
 *   - still filterable by age group (JUNIOR/SENIOR/BOTH)
 */
const prisma = new PrismaClient()

async function main() {
  const misclassified = await prisma.resource.findMany({
    where: {
      resourceType: 'PDF',
      OR: [{ stage: { not: null } }, { year: { not: null } }],
    },
    select: { id: true, title: true, level: true, year: true, stage: true },
  })

  console.log(`Found ${misclassified.length} misclassified past paper(s) stored as PDF:`)
  misclassified.forEach((r) => console.log(`  - ${r.title} (level=${r.level}, year=${r.year}, stage=${r.stage})`))

  if (misclassified.length === 0) {
    console.log('No misclassified past papers found. Nothing to fix.')
    return
  }

  const result = await prisma.resource.updateMany({
    where: {
      resourceType: 'PDF',
      OR: [{ stage: { not: null } }, { year: { not: null } }],
    },
    data: { resourceType: 'PAST_PAPER' },
  })

  console.log(`\nUpdated ${result.count} resource(s) from PDF to PAST_PAPER.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
