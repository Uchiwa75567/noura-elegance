CREATE VIEW catalog.public_products AS
SELECT p.id, p.name, p.description, p.price_fcfa AS price,
       p.sizes, p.colors, p.is_new AS "isNew", p.position,
       p.category_id AS "categoryId", c.name AS category,
       p.collection_id AS collection,
       jsonb_build_object('assetKey', i.asset_key, 'url', i.url, 'alt', i.alt_text) AS image
FROM catalog.products p
JOIN catalog.categories c ON c.id = p.category_id
JOIN LATERAL (
    SELECT asset_key, url, alt_text
    FROM catalog.product_images
    WHERE product_id = p.id
    ORDER BY position
    LIMIT 1
) i ON true
WHERE p.published_at <= CURRENT_TIMESTAMP;

CREATE VIEW catalog.public_categories AS
SELECT c.id, c.name, c.position
FROM catalog.categories c
WHERE EXISTS (SELECT 1 FROM catalog.public_products p WHERE p."categoryId" = c.id);

CREATE VIEW catalog.public_collections AS
SELECT c.id, c.name, c.description, c.position
FROM catalog.collections c
WHERE EXISTS (SELECT 1 FROM catalog.public_products p WHERE p.collection = c.id);
