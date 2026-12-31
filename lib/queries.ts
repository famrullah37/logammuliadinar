import "server-only";

// SELECT yang menghasilkan bentuk objek bersarang sama seperti yang dipakai UI
// (objek bersarang): brands{...}, product_variants{..., products{...}}.

export const PRICE_SELECT = `
  SELECT pr.id, pr.brand_id, pr.variant_id, pr.harga_beli, pr.harga_buyback, pr.image_url, pr.description, pr.stock, pr.created_at, pr.updated_at,
         json_build_object('id', b.id, 'name', b.name) AS brands,
         json_build_object(
           'id', v.id, 'type_name', v.type_name, 'weight', v.weight, 'ship_weight', v.ship_weight, 'product_id', v.product_id,
           'products', json_build_object('id', p.id, 'name', p.name)
         ) AS product_variants
    FROM prices pr
    JOIN brands b ON b.id = pr.brand_id
    JOIN product_variants v ON v.id = pr.variant_id
    JOIN products p ON p.id = v.product_id
`;

/** Baris produk satu pesanan (keranjang), urut baris, dengan nama produk & brand. */
export const ORDER_ITEMS_JSON = (alias: string) => `
  (SELECT COALESCE(json_agg(json_build_object(
            'id', i.id, 'line', i.line, 'variant_id', i.variant_id, 'brand_id', i.brand_id,
            'quantity', i.quantity, 'harga_beli', i.harga_beli, 'subtotal', i.subtotal, 'stock_held', i.stock_held,
            'product_name', p.name, 'type_name', v.type_name, 'weight', v.weight, 'ship_weight', v.ship_weight,
            'purity', v.purity, 'brand_name', b.name
          ) ORDER BY i.line), '[]'::json)
     FROM order_items i
     JOIN product_variants v ON v.id = i.variant_id
     JOIN products p ON p.id = v.product_id
     JOIN brands b ON b.id = i.brand_id
    WHERE i.order_id = ${alias}.id)`;

/** Baris produk satu transaksi buyback. */
export const BUYBACK_ITEMS_JSON = (alias: string) => `
  (SELECT COALESCE(json_agg(json_build_object(
            'id', i.id, 'line', i.line, 'variant_id', i.variant_id, 'brand_id', i.brand_id,
            'quantity', i.quantity, 'harga_buyback', i.harga_buyback, 'subtotal', i.subtotal,
            'product_name', p.name, 'type_name', v.type_name, 'weight', v.weight, 'purity', v.purity, 'brand_name', b.name
          ) ORDER BY i.line), '[]'::json)
     FROM buyback_items i
     JOIN product_variants v ON v.id = i.variant_id
     JOIN products p ON p.id = v.product_id
     JOIN brands b ON b.id = i.brand_id
    WHERE i.buyback_id = ${alias}.id)`;

// Pesanan + daftar item (keranjang). Kolom produk lama di orders hanya untuk data lama.
export const ORDER_SELECT = `
  SELECT o.*, ${ORDER_ITEMS_JSON("o")} AS items
    FROM orders o
`;

/** Kolom jejak audit untuk daftar admin: nama pembuat (transaksi toko) & pengubah status terakhir. */
export const actorColumns = (alias: string) => `
  (SELECT COALESCE(u.name, split_part(u.email, '@', 1)) FROM admin_users u WHERE u.id = ${alias}.created_by) AS created_by_name,
  (SELECT COALESCE(u.name, split_part(u.email, '@', 1)) FROM admin_users u WHERE u.id = ${alias}.status_by) AS status_by_name`;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
