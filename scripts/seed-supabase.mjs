import { Client } from "pg"

const requiredDatabaseVars = [
  "SUPABASE_DB_HOST",
  "SUPABASE_DB_USER",
  "SUPABASE_DB_PASSWORD",
]
const missingDatabaseVars = requiredDatabaseVars.filter(
  (name) => !process.env[name]?.trim(),
)
if (missingDatabaseVars.length > 0) {
  throw new Error(
    `Missing required database configuration: ${missingDatabaseVars.join(", ")}`,
  )
}

const DB_CONFIG = {
  host: process.env.SUPABASE_DB_HOST,
  port: Number(process.env.SUPABASE_DB_PORT || 5432),
  user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD,
  database: process.env.SUPABASE_DB_NAME || "postgres",
  ssl: { rejectUnauthorized: false },
}

const topics = [
  { name: "Mexanika", type: "TOPIC", description: "Mexanika müzəvvəsələri" },
  { name: "Kinematika", type: "TOPIC", description: "Hərəkətin təhlili" },
  { name: "Dinamika", type: "TOPIC", description: "Güc və hərəkət əlaqəsi" },
  { name: "Statika", type: "TOPIC", description: "Hərakətsiz sistemlər" },
  { name: "Enerji və impuls", type: "TOPIC", description: "Enerji konservasyonu" },
  { name: "Rəqslər və dalğalar", type: "TOPIC", description: " mechanics" },
  { name: "Molekulyar fizika", type: "TOPIC", description: "Atom və molekula fizikası" },
  { name: "Termodinamika", type: "TOPIC", description: "Isı və termodinamik proseslər" },
  { name: "Elektrik", type: "TOPIC", description: "Elektirk fenomenləri" },
  { name: "Maqnetizm", type: "TOPIC", description: "Maqnetik sahələr" },
  { name: "Optika", type: "TOPIC", description: "Işıq və देखा phenomena" },
  { name: "Atom və nüvə fiziksı", type: "TOPIC", description: "Atom növbəti fizika" },
  { name: "Riyazi üsullar", type: "TOPIC", description: "Fizika üçün riyazi metodlar" },
  { name: "Olimpiada üsulları", type: "TOPIC", description: "Olimpiada hazırlığı üsulları" },
]

const resourceTypes = [
  { name: "Kitab", type: "RESOURCE_TYPE" },
  { name: "PDF", type: "RESOURCE_TYPE" },
  { name: "Video dərs", type: "RESOURCE_TYPE" },
  { name: "Test/imtahan", type: "RESOURCE_TYPE" },
  { name: "Məqalə", type: "RESOURCE_TYPE" },
  { name: "Digər", type: "RESOURCE_TYPE" },
  { name: "Keçmiş Məsələ", type: "RESOURCE_TYPE" },
]

const levels = [
  { name: "Junior", type: "LEVEL" },
  { name: "Senior", type: "LEVEL" },
  { name: "Her iki seviyyə", type: "LEVEL" },
]

const years = [2020, 2021, 2022, 2023, 2024, 2025]
const stages = ["I mərhələ", "II mərhələ", "Final"]

async function main() {
  const client = new Client(DB_CONFIG)
  await client.connect()
  console.log("Connected to Supabase PostgreSQL.")

  try {
    const allCategories = [...topics, ...resourceTypes, ...levels]
    for (const cat of allCategories) {
      await client.query(`
        INSERT INTO public.categories (name, type, description, is_active)
        VALUES ($1, $2, $3, true)
        ON CONFLICT (name) DO UPDATE SET
          type = EXCLUDED.type,
          description = EXCLUDED.description,
          is_active = true;
      `, [cat.name, cat.type, cat.description || null])
    }
    console.log(`Seeded ${allCategories.length} categories.`)

    for (const y of years) {
      const yearRes = await client.query(`
        INSERT INTO public.rfo_years (year, label, is_active)
        VALUES ($1, $2, true)
        ON CONFLICT (year) DO UPDATE SET is_active = true
        RETURNING id;
      `, [y, `${y}`])
      const yearId = yearRes.rows[0].id

      for (const st of stages) {
        await client.query(`
          INSERT INTO public.rfo_stages (year_id, stage, description, is_active)
          VALUES ($1, $2, $3, true)
          ON CONFLICT (year_id, stage) DO UPDATE SET
            description = EXCLUDED.description,
            is_active = true;
        `, [yearId, st, `${y} RFO Fizika ${st}`])
      }
    }
    console.log(`Seeded ${years.length} RFO years and stages.`)

    await client.query("NOTIFY pgrst, 'reload schema';")
    console.log("Seed completed.")
  } finally {
    await client.end()
  }
}

main().catch(err => {
  console.error("Seed error:", err)
  process.exit(1)
})
