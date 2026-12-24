# Khushi's Zone — Supabase Database Directory

This directory contains the complete, ordered, idempotent PostgreSQL migration and seed scripts prepared for **Supabase PostgreSQL**.

The original AWS RDS source files in `website/backend/src/db/` have been left untouched as historical reference.

## Structure

```text
database/
├── migrations/
│   ├── 001_initial_schema.sql          # 29 tables + 3 compatibility views (FK-ordered)
│   ├── 002_functions_and_triggers.sql  # Documents 0 custom functions/triggers/ENUMs/extensions
│   ├── 003_indexes_and_constraints.sql # All indexes & partial unique indexes
│   └── 004_rls_security.sql            # Enables RLS (default-deny for Data API) on all tables
├── seeds/
│   ├── 001_lookup_data.sql             # Verified lookup rows (10 colors, 7 sizes)
│   └── development_seed.sql            # Optional default manufacturer/supplier placeholder
├── verify_schema.sql                   # Non-destructive post-migration validation queries
└── README.md
```

## How to Apply in Supabase

### Option A: Supabase Dashboard SQL Editor (recommended for initial setup)

Run the files **in exact order**:

1. `migrations/001_initial_schema.sql`
2. `migrations/002_functions_and_triggers.sql`
3. `migrations/003_indexes_and_constraints.sql`
4. `migrations/004_rls_security.sql`
5. `seeds/001_lookup_data.sql`
6. *(Optional, dev only)* `seeds/development_seed.sql`
7. `verify_schema.sql` (confirm all 29 tables report `OK` and `rls_enabled = true`)

### Option B: Command Line (`psql`)

```bash
export DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"

for f in migrations/*.sql seeds/001_lookup_data.sql; do
  echo "Applying $f..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

psql "$DATABASE_URL" -f verify_schema.sql
```

### Option C: Existing Backend Migration Runner

You can also run the backend connectivity check after setting `DATABASE_URL` in `website/backend/.env`:

```bash
cd website/backend
node -e 'require("./src/config/db").initializeDatabase().then(() => process.exit(0))'
```

## Notes

- No production data from AWS RDS is included here because AWS access and database backups were unavailable.
- `newsletters.id` was corrected from MySQL `INT AUTO_INCREMENT PRIMARY KEY` (found in the prior git revision) to PostgreSQL `SERIAL PRIMARY KEY`.
- Legacy tables `item_colors` and `item_variants` are included because `backend/src/models/item.model.js` actively queries them.
- `payment_details` and `order_fulfillments` (from legacy migration `001`) are included because the backend order/fulfillment and manufacturer seed code actively use them.
- See `../../SUPABASE_MIGRATION.md` for the full migration guide, Render deployment setup, and security notes.
