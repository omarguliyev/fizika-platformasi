async function main() {
  const nextEnv = await import("@next/env")
  const loadEnvConfig = nextEnv.loadEnvConfig ?? nextEnv.default?.loadEnvConfig
  if (typeof loadEnvConfig !== "function") {
    throw new Error("Next.js environment loader is unavailable")
  }
  loadEnvConfig(process.cwd())

  const { PrismaClient } = await import("@prisma/client")
  const bcrypt = (await import("bcryptjs")).default
  const prisma = new PrismaClient()

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  const previousEmail = process.env.ADMIN_PREVIOUS_EMAIL?.trim().toLowerCase()

  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env")
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters long")
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 12)
    const existingAdmin = await prisma.admin.findUnique({ where: { email } })

    if (existingAdmin) {
      await prisma.admin.update({
        where: { id: existingAdmin.id },
        data: { password: hashedPassword },
      })
    } else if (previousEmail) {
      const previousAdmin = await prisma.admin.findUnique({ where: { email: previousEmail } })
      if (!previousAdmin) {
        throw new Error("ADMIN_PREVIOUS_EMAIL does not match an existing admin account")
      }

      await prisma.admin.update({
        where: { id: previousAdmin.id },
        data: { email, password: hashedPassword },
      })
    } else {
      await prisma.admin.create({
        data: { email, name: "Admin User", password: hashedPassword },
      })
    }

    console.log("Prisma admin account synchronized.")
  } finally {
    await prisma.$disconnect()
  }

  // Also synchronize Supabase profiles if possible
  try {
    const { createClient } = await import("@supabase/supabase-js")
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!supabaseUrl || !serviceRoleKey) {
      console.warn(
        "Supabase admin sync skipped: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set.",
      )
    } else {
      const supabase = createClient(supabaseUrl, serviceRoleKey)

      // Find the auth user by email
      const { data: users, error: listError } = await supabase.auth.admin.listUsers()
      if (listError) {
        console.warn("Supabase admin sync skipped:", listError.message)
      } else {
        const targetUser = users.users.find(
          (u) => u.email && u.email.toLowerCase() === email,
        )
        if (targetUser) {
          const { error: updateError } = await supabase
            .from("profiles")
            .update({ role: "admin", updated_at: new Date().toISOString() })
            .eq("id", targetUser.id)

          if (updateError) {
            console.warn("Supabase admin profile update failed:", updateError.message)
          } else {
            console.log(
              `Supabase admin profile verified: ${email} (role: admin, id: ${targetUser.id})`,
            )
          }
        } else {
          console.log(
            `Notice: ${email} is not yet found in Supabase auth.users. Once registered in Supabase Auth, an administrator can grant the admin role via the Supabase Dashboard or the /api/users/admin endpoint.`,
          )
        }
      }
    }
  } catch (supabaseErr) {
    console.warn("Supabase admin sync skipped:", supabaseErr instanceof Error ? supabaseErr.message : String(supabaseErr))
  }

  console.log("Admin account synchronization completed.")
}

main().catch((error) => {
  console.error("Admin account synchronization failed:", error instanceof Error ? error.message : "Unknown error")
  process.exitCode = 1
})
