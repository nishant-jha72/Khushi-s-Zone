# Khushi's Zone — AWS RDS to Supabase PostgreSQL Migration Guide

> **Production Data Status:** Only the **database schema, reference lookup data, and application infrastructure** have been migrated. Existing AWS RDS production records (users, categories, products, orders, payments, promo codes, reviews, newsletter subscribers, etc.) **could not be exported or imported** because access to the AWS account/RDS instance and database backups were unavailable.

---

## 1. Original AWS Database Architecture

| Component | Original Setup |
| --- | --- |
| Database Host | Amazon AWS RDS PostgreSQL (`DB_HOST` matching `*.rds.amazonaws.com`, port `5432`) |
| Driver / Access Layer | `pg` (`pg.Pool`, raw parameterized SQL queries — no ORM) |
| Connection Env Vars | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` |
| SSL | Hardcoded `{ rejectUnauthorized: false }` |
| Schema Sources | `backend/src/db/schema.sql`, `backend/src/db/migrations/001–003`, plus prior git revision `28a1680:backend/src/db/schema.sql` |
| Auth | Custom Express.js JWT + bcrypt + Google OAuth (handled in Node.js, not RDS/Supabase Auth) |
| Media Storage | Cloudinary (unchanged) |
| Caching | Upstash Redis (unchanged) |
| Payments | Razorpay (unchanged) |
| Hosting | Frontend on Vercel, Backend on Render |

---

## 2. New Supabase Database Architecture

| Component | New Setup |
| --- | --- |
| Database Host | **Supabase PostgreSQL** (via Supavisor pooler or direct connection) |
| Recommended Connection Mode | **Session pooler** (port `5432`, IPv4-compatible — ideal for persistent Render Express servers using transactions & `FOR UPDATE` locks) |
| Alternative Modes | Direct connection (`5432`, IPv6 by default) or Transaction pooler (`6543`, IPv4) |
| Driver / Access Layer | Preserved `pg` (`pg.Pool`, v8.23.1) — zero ORM added |
| Primary Connection Env Var | `DATABASE_URL` (alias: `SUPABASE_DB_URL`; legacy AWS `DB_*` variables completely removed) |
| SSL Handling | Configurable (`DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED`, `DB_SSL_CA`); strips `?sslmode=...` so `pg-connection-string` does not override explicit `ssl` options |
| Pool Resilience | `keepAlive: true`, `keepAliveInitialDelayMillis: 10000`, idle client `pool.on("error")` handler, graceful shutdown on `SIGINT`/`SIGTERM` |
| Security Hardening | RLS enabled (default-deny for PostgREST `anon`/`authenticated`) on all 29 tables; `security_invoker = true` on all 3 compatibility views |
| Migration Directory | `website/database/` (original `website/backend/src/db/` files preserved untouched) |

---

## 3. Recreated Tables (29) & Views (3)

Defined in strict foreign-key dependency order in [`database/migrations/001_initial_schema.sql`](./database/migrations/001_initial_schema.sql):

### Tables

1. `users` — customer & admin accounts, auth tokens, Google OAuth IDs
2. `categories` — hierarchical product categories (`parent_id -> categories.id`)
3. `payment_details` — manufacturer bank/UPI settlement info *(recovered from legacy migration `001`)*
4. `manufacturer_details` — manufacturer shop profiles (`payment_details_id -> payment_details.id`)
5. `items` — primary product catalog table (`sizes VARCHAR(100)[]`, pricing, SKU, brand, status)
6. `colors` — normalized color lookup
7. `sizes` — normalized size lookup with `display_order`
8. `item_colors` — legacy per-item colors *(recovered from git `28a1680:schema.sql`; actively queried by `item.model.js`)*
9. `item_variants` — legacy item variant fallback *(recovered from git `28a1680:schema.sql`; fallback in `item.model.js`)*
10. `product_variants` — normalized sellable variants (`product × color × size`)
11. `suppliers` — dropshipping suppliers
12. `supplier_products` — supplier-to-variant cost & SKU mapping
13. `cart_items` — user shopping cart items
14. `wishlist_items` — user wishlist entries
15. `user_address` — saved delivery addresses with default-per-user constraint and lat/lng
16. `promo_codes` — coupon definitions (FIXED / PERCENTAGE, limits, date windows)
17. `orders` — orders with paise precision, promo snapshots, shipping address, status (`promo_code_id -> promo_codes.id` restored)
18. `order_items` — order line-item snapshots (product, variant, manufacturer, supplier cost)
19. `order_fulfillments` — multi-manufacturer fulfillment records *(recovered from legacy migration `001`; actively queried by `orderRoutes.js` & `orderService.js`)*
20. `payments` — Razorpay & COD payment attempts (`amount_paise`, `refunded_amount_paise`, `metadata JSONB`)
21. `payment_webhook_events` — idempotent Razorpay webhook log (`BIGSERIAL`, `payload JSONB`)
22. `shipments` — courier tracking records linked to orders & suppliers
23. `order_status_history` — audit trail of order status transitions
24. `promo_code_usage` — per-user/per-order promo redemption ledger
25. `product_media` — Cloudinary image/video gallery records
26. `reviews` — customer product ratings (1–5) & reviews
27. `product_events` — funnel/conversion analytics events
28. `returns` — return/refund requests
29. `newsletters` — newsletter subscribers *(recovered from git `28a1680:schema.sql`; fixed MySQL `INT AUTO_INCREMENT PRIMARY KEY` → PostgreSQL `SERIAL PRIMARY KEY`)*

### Compatibility Views (`WITH (security_invoker = true)`)

1. `products` (over `items`)
2. `customers` (over `users`)
3. `addresses` (over `user_address`)

### Schema Discrepancies Reconciled

| Discrepancy | Resolution |
| --- | --- |
| `newsletters` missing from current `schema.sql` and had MySQL `AUTO_INCREMENT` in git history | Restored with PostgreSQL `SERIAL PRIMARY KEY` |
| `item_colors` & `item_variants` removed from current `schema.sql` but still queried by `item.model.js` | Restored from git `28a1680:schema.sql` so product detail endpoints do not crash |
| `payment_details` & `order_fulfillments` only existed in migration `001` | Included in `001_initial_schema.sql` |
| `orders` declared before `user_address` and `promo_codes` in old `schema.sql` | Reordered strictly by FK dependencies |
| `items.manufacturer_id` / `order_items.manufacturer_id` (`ON DELETE RESTRICT` in `001` vs `SET NULL` in `schema.sql`) | Followed newer `schema.sql` (`ON DELETE SET NULL`) |
| `orders.payment_status` default (`'Paid'` in `schema.sql`, `'pending'` in `001`, `'PENDING'` in `003`) | Followed `schema.sql` (`'Paid'`); `orderService.js` always explicitly inserts `'PENDING'` |

---

## 4. Constraints & Indexes

- **Inline Primary Keys:** `SERIAL` (28 tables), `BIGSERIAL` (`payment_webhook_events`)
- **Inline Foreign Keys:** 44 FK constraints preserving `CASCADE`, `SET NULL`, and `RESTRICT` behaviors
- **Unique Constraints:** `users.email`, `categories.slug`, `items.slug`, `colors.name`, `sizes.name`, `item_colors(item_id, color_name)`, `item_variants(item_id, color_id, size)`, `product_variants.sku`, `product_variants(product_id, color_id, size_id)`, `supplier_products(supplier_id, variant_id)`, `cart_items(user_id, item_id, size)`, `wishlist_items(user_id, item_id)`, `orders.order_number`, `promo_codes.code`, `promo_code_usage(promo_code_id, user_id, order_id)`, `promo_code_usage(order_id)`, `payment_webhook_events.event_id`, `newsletters.email`
- **Check Constraints:** `payment_details.payment_method`, `product_variants.selling_price >= 0`, `product_variants.stock_quantity >= 0`, `supplier_products.supplier_cost >= 0`, `user_address.address_type`, `promo_codes` type/value/percentage/limit checks, `order_items.quantity > 0`, `payments.amount >= 0`, `chk_payments_amount_paise_nonneg`, `chk_payments_refunded_paise_nonneg`, `product_media.media_type`, `reviews.rating BETWEEN 1 AND 5`, `returns.refund_amount >= 0`
- **Indexes (41 total)** in [`database/migrations/003_indexes_and_constraints.sql`](./database/migrations/003_indexes_and_constraints.sql), including **4 partial unique indexes**:
  - `idx_items_slug` (`WHERE slug IS NOT NULL`)
  - `idx_payments_razorpay_order_id` (`WHERE razorpay_order_id IS NOT NULL`)
  - `idx_payments_razorpay_payment_id` (`WHERE razorpay_payment_id IS NOT NULL`)
  - `idx_user_address_one_default` (`WHERE is_default = TRUE`)

---

## 5. Database Functions, Triggers, ENUMs & Extensions

Audit of all source SQL files and backend queries confirmed:

- **Custom PostgreSQL Functions / Stored Procedures:** None
- **Triggers:** None (`updated_at` columns are maintained explicitly in backend SQL queries via `CURRENT_TIMESTAMP`)
- **Custom ENUM Types:** None (status/type columns use `VARCHAR` + `CHECK` constraints)
- **PostgreSQL Extensions:** None required
- **Materialized Views:** None

[`database/migrations/002_functions_and_triggers.sql`](./database/migrations/002_functions_and_triggers.sql) documents this explicitly without inventing unrequested database objects.

---

## 6. Environment Variables

### Backend (`website/backend/.env` and Render)

See [`backend/.env.example`](./backend/.env.example) for the complete template (placeholders only).

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Supabase PostgreSQL connection URI (Session pooler recommended for Render) |
| `SUPABASE_DB_URL` | No | Optional alias used only if `DATABASE_URL` is unset |
| `DB_SSL` | No | Defaults to enabled; set `false` only for local PostgreSQL without TLS |
| `DB_SSL_REJECT_UNAUTHORIZED` | No | Defaults to `false`; set `true` when verifying against system CAs |
| `DB_SSL_CA` | No | Optional PEM CA certificate (`\n`-escaped) for strict TLS verification |
| `DB_POOL_MAX` | No | Max pool connections (default `20`; lower to e.g. `10` if using Supabase Free tier limits) |
| `DB_IDLE_TIMEOUT_MS` | No | Idle timeout in ms (default `30000`) |
| `DB_CONNECTION_TIMEOUT_MS` | No | Connection timeout in ms (default `10000`) |

*(All other existing variables — `PORT`, `CLIENT_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `GOOGLE_CLIENT_ID`, `EMAIL_*`, `ORDER_NOTIFICATION_EMAIL`, `CLOUDINARY_*`, `ADMIN_BOOTSTRAP_SECRET`, `UPSTASH_REDIS_REST_*`, `RAZORPAY_*` — remain unchanged.)*

### Frontend (`website/frontend/.env` and Vercel)

Audit confirmed **zero AWS or database references** in frontend code or env vars. Only `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`, and optional public `VITE_RAZORPAY_KEY_ID` are used. Never add `DATABASE_URL`, `SUPABASE_DB_URL`, or any Supabase `service_role` key to Vercel/frontend env vars.

---

## 7. Supabase Project Configuration Instructions

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Choose a region closest to your Render backend (e.g., `ap-south-1` / Mumbai for India).
3. Save the database password securely (do not commit it).
4. Open **Project Settings → Connect** (or **Database → Connection string**):
   - Select **Session pooler** (port `5432`) for Render and local development (IPv4-compatible, supports transactions and `FOR UPDATE` row locks).
   - Copy the URI and substitute your password (URL-encode special characters like `@`, `#`, `:`, `/`, `?`).
5. *(Recommended security check)* Since this app does not use Supabase Auth or PostgREST from the browser, migration `004_rls_security.sql` enables RLS on every table with no permissive public policies, blocking `anon`/`authenticated` Data API access while keeping your backend `postgres` connection working normally.

---

## 8. How to Execute SQL Migration Scripts

### Option A: Supabase SQL Editor

Run each file **in order**:

1. `website/database/migrations/001_initial_schema.sql`
2. `website/database/migrations/002_functions_and_triggers.sql`
3. `website/database/migrations/003_indexes_and_constraints.sql`
4. `website/database/migrations/004_rls_security.sql`
5. `website/database/seeds/001_lookup_data.sql` *(verified lookup data: 10 colors, 7 sizes)*
6. *(Optional, dev only)* `website/database/seeds/development_seed.sql` *(placeholder manufacturer/supplier — replace dummy bank/contact values before real use)*
7. `website/database/verify_schema.sql` *(confirm all 29 tables report `OK` and `rls_enabled = true`)*

### Option B: `psql` CLI

```bash
export DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"

for f in website/database/migrations/*.sql website/database/seeds/001_lookup_data.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

psql "$DATABASE_URL" -f website/database/verify_schema.sql
```

---

## 9. How to Configure Render (Backend)

1. Open your Render Web Service → **Environment**.
2. Add `DATABASE_URL` with your Supabase **Session pooler** URI.
3. *(Optional)* Set `DB_POOL_MAX=10` to stay comfortably within Supabase pooler limits.
4. Remove old AWS RDS variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) once `DATABASE_URL` is confirmed working.
5. Ensure `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ADMIN_BOOTSTRAP_SECRET` are explicitly set (do not rely on hardcoded fallbacks in code).
6. Ensure `CLIENT_URL` (and `FRONTEND_URL`, used in newsletter links in `emailService.js`) match your Vercel production URL.
7. Trigger a manual redeploy and confirm startup logs show:
   `📡 Connected to PostgreSQL (DATABASE_URL) db="postgres" user="postgres.<ref>" host="...pooler.supabase.com:5432"`

---

## 10. How to Run Locally

1. Update `website/backend/.env` with your Supabase `DATABASE_URL` (and remove/comment out old AWS `DB_*` variables).
2. Verify connectivity:
   ```bash
   cd website/backend
   node -e 'require("./src/config/db").initializeDatabase().then(() => process.exit(0))'
   ```
3. Start the backend and frontend:
   ```bash
   cd website/backend && npm run dev
   cd website/frontend && npm run dev
   ```

---

## 11. Testing & Validation Results

### Completed Automated Checks (Local)

| Check | Result |
| --- | --- |
| Static SQL validation (`001`–`004` & seeds) | PASS — 29 tables, 44 FKs (strict dependency order), 3 views, 41 indexes, 29/29 RLS enabled, balanced parens & `BEGIN/COMMIT`, no MySQL `AUTO_INCREMENT` |
| Backend SQL table cross-check | PASS — 0 missing backend-referenced tables |
| `db.js` unit checks (`DATABASE_URL`, `SUPABASE_DB_URL`, `sslmode` stripping, `DB_SSL=false`, `DB_SSL_REJECT_UNAUTHORIZED=true`, legacy `DB_HOST` fallback, password redaction) | PASS |
| Express app load (`src/server.js`) | PASS |
| Backend payment integration tests (`npm run test:payments`) | PASS — 14/14 tests passed |
| Frontend TypeScript + Vite build (`npm run build`) | PASS — built in 1.33s (`dist/` generated cleanly) |

### Post-Deployment Manual Verification Checklist (against live Supabase)

Run after applying migrations and setting `DATABASE_URL`:

- [ ] `verify_schema.sql` returns 29 `OK` tables, 3 views, `colors_count = 10`, `sizes_count = 7`, `rls_enabled = true`
- [ ] `POST /api/auth/register`, email verification, `POST /api/auth/login`, `POST /api/auth/google`, `GET /api/auth/me`
- [ ] `GET /api/user/profile` & `PUT /api/user/profile`
- [ ] `GET /api/categories`, `GET /api/products`, `GET /api/products/:id`, `GET /api/products/latest`
- [ ] `GET /api/colors`, `GET /api/sizes`
- [ ] Cart CRUD (`/api/cart`) & Wishlist toggle (`/api/wishlist/toggle`)
- [ ] Address CRUD (`/api/addresses`) — verify single-default unique partial index behavior
- [ ] Admin product CRUD & Cloudinary media upload/delete
- [ ] Promo code creation & validation (`/api/admin/promo`, `/api/promo/validate`)
- [ ] Order creation (COD) & retrieval (`/api/orders`, `/api/user/orders`, `/api/orders/admin/all`)
- [ ] Razorpay test-mode flow (`/api/payments/config`, `/create-order`, `/verify`, `/webhook`)
- [ ] Newsletter subscribe/unsubscribe (`/api/subscribe`, `/api/unsubscribe`)

---

## 12. Known Limitations & Pre-Existing Issues Discovered

These pre-existing issues were identified during the audit and intentionally **left unchanged** to avoid modifying unrelated business logic:

1. **No live Supabase execution yet:** Migrations could not be executed against a live Supabase instance from this environment because no Supabase project credentials (`DATABASE_URL`) are configured here.
2. **Pre-existing SQL bug in `backend/src/services/payment.service.js` line 1402:** On Razorpay `refund.created` webhook events, the query runs `SELECT order_id, order_status ... FROM orders WHERE id = $1`, but the `orders` table primary key column is `id` (not `order_id`).
3. **Pre-existing parameter mismatch in `backend/src/routes/orderRoutes.js` lines 518–527:** When updating a fulfillment to `shipped` or `delivered`, `fulfillment_status = $${idx++}` is pushed without appending `status` to `params`.
4. **Pre-existing env var inconsistency in `backend/src/services/emailService.js` lines 252 & 267:** Newsletter email links use `process.env.FRONTEND_URL`, whereas auth emails use `process.env.CLIENT_URL`.
5. **Pre-existing non-standard status code in `backend/src/routes/authRoutes.js` line 369:** Returns HTTP `444` instead of `404` when user is not found.
6. **Pre-existing hardcoded fallback secrets** in `backend/src/middleware/authMiddleware.js:3` and `backend/src/routes/authRoutes.js:402` — always override via Render env vars.
7. **Pre-existing duplicate `module.exports`** in `backend/src/models/item.model.js:655` (overwritten by line 657).
8. **Security note on privileged backend role:** Because the Express backend connects via the `postgres` role (which bypasses RLS), any SQL injection or auth bypass in Express would have full table access. Keep all queries parameterized, maintain `authenticateToken` / `requireAdmin` middleware, and never expose database credentials to the frontend.

---

## 13. Production Data Migration Status

- **Transferred from AWS RDS:** **None** (AWS account access and database dumps/backups were unavailable).
- **Seeded from verified repo sources:**
  - `colors` (10 rows) and `sizes` (7 rows) from `backend/src/db/migrations/002_implement_pdf_blueprint.sql`
  - Optional development-only default manufacturer/supplier template from `backend/src/db/seed_manufacturer.js` (NOT automatically inserted in production seed)
- **Next steps to repopulate production data:**
  1. Register your admin account via the app and promote it using `POST /api/auth/make-admin` (with `ADMIN_BOOTSTRAP_SECRET`).
  2. Recreate real manufacturer/supplier records with valid bank/UPI/contact details.
  3. Recreate product categories (note: `getLatestProducts` in `item.model.js:645` filters `WHERE category_id = 1`, so create your primary category first or verify its ID).
  4. Re-add products (existing Cloudinary URLs can be reused if you still have access to your Cloudinary dashboard).
  5. Recreate active promo codes via the Admin portal.
