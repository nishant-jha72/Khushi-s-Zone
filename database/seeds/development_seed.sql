-- =============================================================================
-- Khushi's Zone — Optional Development Seed: Default Manufacturer & Supplier
-- =============================================================================
-- Source: website/backend/src/db/seed_manufacturer.js
--
-- IMPORTANT:
--   - Do NOT run blindly in production with placeholder bank/contact values.
--     Replace placeholders with your real manufacturer details before live use.
--   - Production data from AWS RDS was unavailable during migration, so this
--     seed intentionally contains NO customer accounts, products, categories,
--     orders, promo codes, or payment transactions.
--   - Safe to execute multiple times (idempotent).
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_payment_details_id INT;
  v_manufacturer_id INT;
BEGIN
  SELECT id INTO v_manufacturer_id
  FROM manufacturer_details
  WHERE shop_name = 'Khushi''s Zone Default Manufacturer'
  LIMIT 1;

  IF v_manufacturer_id IS NULL THEN
    INSERT INTO payment_details (
      payment_method,
      account_holder_name,
      bank_account_number,
      ifsc_code,
      settlement_notes
    ) VALUES (
      'bank_transfer',
      'Khushi''s Zone',
      'XXXXXXXXXXXX',
      'XXXX0000000',
      'Dummy payment details for default manufacturer'
    )
    RETURNING id INTO v_payment_details_id;

    INSERT INTO manufacturer_details (
      shop_name,
      owner_name,
      personal_number,
      email,
      shop_type,
      cod_allowed,
      payment_details_id,
      pickup_address,
      city,
      state,
      postal_code,
      country,
      is_active
    ) VALUES (
      'Khushi''s Zone Default Manufacturer',
      'Default Owner',
      '+91 9999999999',
      'manufacturer@khushizone.com',
      'Clothing',
      TRUE,
      v_payment_details_id,
      'Default Warehouse Address',
      'Delhi',
      'Delhi',
      '110001',
      'India',
      TRUE
    )
    RETURNING id INTO v_manufacturer_id;
  END IF;

  -- Mirror manufacturer into suppliers table (as migration 002 does)
  INSERT INTO suppliers (name, contact_email, contact_phone, status)
  SELECT
    shop_name,
    email,
    personal_number,
    CASE WHEN is_active THEN 'active' ELSE 'inactive' END
  FROM manufacturer_details
  WHERE id = v_manufacturer_id
    AND NOT EXISTS (
      SELECT 1 FROM suppliers WHERE suppliers.name = manufacturer_details.shop_name
    );

  -- Assign default manufacturer only to any items missing manufacturer_id
  UPDATE items
  SET manufacturer_id = v_manufacturer_id
  WHERE manufacturer_id IS NULL;
END $$;

COMMIT;
