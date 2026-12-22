-- Template: execute only on independently verified test-catalog branch.
-- Create LOGIN roles using Neon UI separately, never run migrations as application roles.
-- Substitute identifiers only if different role names are explicitly configured.
BEGIN;
GRANT USAGE ON SCHEMA catalog TO noura_catalog_reader, noura_order_writer, noura_admin_app;
GRANT SELECT ON catalog.public_products,catalog.public_categories,catalog.public_collections TO noura_catalog_reader;
GRANT SELECT ON catalog.shop_settings TO noura_catalog_reader;
GRANT SELECT ON catalog.public_products TO noura_order_writer;
GRANT USAGE ON SCHEMA checkout TO noura_order_writer, noura_admin_app;
GRANT INSERT(request_id,customer_name,customer_phone,fulfillment,delivery_address,payment_method,subtotal_fcfa,delivery_fee_fcfa,items)
 ON checkout.orders TO noura_order_writer;
GRANT SELECT(request_id,id,subtotal_fcfa,total_fcfa) ON checkout.orders TO noura_order_writer;
GRANT SELECT ON checkout.orders TO noura_admin_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON catalog.categories,catalog.collections,catalog.products,catalog.product_images TO noura_admin_app;
GRANT SELECT,INSERT,UPDATE ON catalog.shop_settings TO noura_admin_app;
GRANT USAGE ON SCHEMA administration TO noura_admin_app;
GRANT SELECT ON administration.admins TO noura_admin_app;
COMMIT;
