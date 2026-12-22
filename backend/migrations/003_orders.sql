-- Private order records. The public catalog reader receives no access.
CREATE SCHEMA IF NOT EXISTS checkout;
REVOKE ALL ON SCHEMA checkout FROM PUBLIC;

CREATE TABLE checkout.orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    customer_name text NOT NULL CHECK (length(customer_name) BETWEEN 2 AND 120),
    customer_phone text NOT NULL CHECK (length(customer_phone) BETWEEN 7 AND 25),
    fulfillment text NOT NULL CHECK (fulfillment IN ('pickup', 'delivery')),
    delivery_address text,
    payment_method text NOT NULL CHECK (payment_method IN ('cash', 'mobile_money')),
    payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed')),
    order_status text NOT NULL DEFAULT 'pending_confirmation' CHECK (order_status IN ('pending_confirmation', 'confirmed', 'cancelled', 'fulfilled')),
    subtotal_fcfa integer NOT NULL CHECK (subtotal_fcfa >= 0),
    delivery_fee_fcfa integer CHECK (delivery_fee_fcfa >= 0),
    total_fcfa integer GENERATED ALWAYS AS (subtotal_fcfa + delivery_fee_fcfa) STORED,
    items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 30),
    CHECK ((fulfillment = 'pickup' AND delivery_address IS NULL AND delivery_fee_fcfa IS NOT NULL AND delivery_fee_fcfa = 0)
        OR (fulfillment = 'delivery' AND delivery_address IS NOT NULL AND length(delivery_address) BETWEEN 5 AND 300))
);
REVOKE ALL ON checkout.orders FROM PUBLIC;
