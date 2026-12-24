-- =============================================================================
-- Khushi's Zone — Supabase PostgreSQL Migration 004: Row Level Security (RLS)
-- =============================================================================
-- Security Model:
--   - Authentication & authorization are handled exclusively by the Express.js
--     backend (JWT access/refresh tokens + bcrypt + Google OAuth + requireAdmin).
--   - The backend connects to Supabase PostgreSQL via `pg.Pool` using the
--     `postgres` database role (which has BYPASSRLS in Supabase) or another
--     privileged server-side role. Therefore enabling RLS WITHOUT permissive
--     public policies will NOT block any backend query.
--   - At the same time, enabling RLS on every table in `public` ensures that
--     Supabase's auto-generated PostgREST Data API (`anon` and `authenticated`
--     roles) is DEFAULT-DENY — preventing anyone holding a public anon key from
--     reading or modifying users, orders, payments, bank details, or addresses.
--
-- IMPORTANT:
--   - Do NOT use the Supabase `service_role` key or DATABASE_URL in React.
--   - If you ever switch the Express backend to a non-owner PostgreSQL role
--     without BYPASSRLS, you MUST either grant BYPASSRLS to that role or add
--     explicit RLS policies scoped to that role before enabling it in prod.
-- =============================================================================

BEGIN;

ALTER TABLE public.users                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_details        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manufacturer_details   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.colors                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sizes                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_colors            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_variants          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_products      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_address           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_fulfillments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_code_usage       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_media          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletters            ENABLE ROW LEVEL SECURITY;

-- Note: Compatibility views (`products`, `customers`, `addresses`) are created
-- with `security_invoker = true` in 001_initial_schema.sql so they inherit the
-- underlying table RLS policies for any non-privileged caller.

COMMIT;
