const { pool } = require("../config/db");
const fs = require("fs");
const path = require("path");
const { seedManufacturer } = require("./seed_manufacturer");

async function runMigrations() {
  const client = await pool.connect();
  try {
    console.log("Running migrations...");
    const migrationsDir = path.join(__dirname, "migrations");
    if (fs.existsSync(migrationsDir)) {
      const files = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith(".sql"))
        .sort();

      for (const file of files) {
        console.log(`Applying migration: ${file}...`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
        await client.query(sql);
        console.log(`✓ Migration applied: ${file}`);
      }
    }

    await client.release();

    console.log("Running seed...");
    await seedManufacturer();
    console.log("All done!");
    process.exit(0);
  } catch (error) {
    console.error("Migration error:", error);
    process.exit(1);
  }
}

if (require.main === module) {
  runMigrations();
}

module.exports = { runMigrations };
