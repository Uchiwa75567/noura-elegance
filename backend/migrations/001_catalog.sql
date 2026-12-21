CREATE SCHEMA catalog;

CREATE TABLE catalog.categories (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 64),
    name text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    position integer NOT NULL DEFAULT 0 CHECK (position >= 0)
);

CREATE TABLE catalog.collections (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 64),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL CHECK (btrim(description) <> ''),
    position integer NOT NULL DEFAULT 0 CHECK (position >= 0)
);

CREATE TABLE catalog.products (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 64),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL CHECK (btrim(description) <> ''),
    category_id text NOT NULL REFERENCES catalog.categories (id),
    collection_id text NOT NULL REFERENCES catalog.collections (id),
    price_fcfa integer CHECK (price_fcfa >= 0),
    sizes text[] NOT NULL CHECK (
        array_ndims(sizes) = 1 AND cardinality(sizes) > 0
        AND array_position(sizes, NULL) IS NULL AND array_position(sizes, '') IS NULL
    ),
    colors text[] NOT NULL CHECK (
        array_ndims(colors) = 1 AND cardinality(colors) > 0
        AND array_position(colors, NULL) IS NULL AND array_position(colors, '') IS NULL
    ),
    is_new boolean NOT NULL DEFAULT false,
    position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
    published_at timestamptz,
    CHECK (published_at IS NULL OR price_fcfa IS NOT NULL)
);

CREATE INDEX products_category_idx ON catalog.products (category_id);
CREATE INDEX products_collection_idx ON catalog.products (collection_id);

CREATE TABLE catalog.product_images (
    product_id text NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
    asset_key text CHECK (asset_key ~ '^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|avif)$'),
    url text CHECK (url ~ '^https://[^/?#@[:space:]]+(/[^[:space:]]*)?$'),
    alt_text text,
    PRIMARY KEY (product_id, position),
    CHECK (num_nonnulls(asset_key, url) = 1)
);
