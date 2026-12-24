-- =============================================================================
-- Khushi's Zone — Supabase PostgreSQL Migration 002: Functions, Triggers,
-- Extensions, ENUMs & Materialized Views
-- =============================================================================
-- Repository Audit Findings:
--   - Custom PostgreSQL ENUM types:     NONE (status/type columns use VARCHAR + CHECK)
--   - Custom PostgreSQL extensions:     NONE required (standard built-in types/functions only)
--   - Custom PostgreSQL functions:      NONE defined in schema.sql or migrations 001–003
--   - Custom PostgreSQL triggers:       NONE defined (updated_at is maintained explicitly
--                                       by backend SQL queries using CURRENT_TIMESTAMP)
--   - Materialized views:               NONE defined
--   - Regular views:                    3 (products, customers, addresses — created in 001)
--
-- Per migration rules, no unrequested or speculative functions/triggers/ENUMs
-- are invented here. This file is kept intentionally idempotent as part of the
-- ordered migration sequence so future database functions/triggers have a home.
-- =============================================================================

SELECT 'Migration 002 complete: no custom functions, triggers, ENUMs, or extensions required by source schema.' AS status;
