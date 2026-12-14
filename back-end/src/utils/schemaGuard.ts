import { Client } from "pg";
import { pool } from "@/prisma/db";
import { ensureRbacSeeded } from "./rbacSeeder";

/**
 * Ensures database schemas, partial/expression indexes, seed defaults,
 * data backfills, and auth.users <-> core_auth.users sync trigger exist idempotently.
 * Table and column DDL is managed by src/prisma/contract.prisma.
 */
export async function ensureSchemaColumns(): Promise<void> {
  const directUrl = (process.env.DIRECT_URL || process.env.DATABASE_URL || "").trim();
  let directClient: Client | null = null;

  if (directUrl) {
    try {
      directClient = new Client({ connectionString: directUrl });
      await directClient.connect();
    } catch {
      directClient = null;
    }
  }

  const execSql = async (sql: string) => {
    const clean = sql.trim().replace(/;+\s*$/, "");
    if (!clean) return;
    if (directClient) {
      await directClient.query(clean);
    } else {
      await pool.query(clean);
    }
  };

  try {
    const bootstrapStatements = [
      `CREATE SCHEMA IF NOT EXISTS store`,
      `CREATE SCHEMA IF NOT EXISTS core_auth`,
      `CREATE SCHEMA IF NOT EXISTS orders`,
      `CREATE SCHEMA IF NOT EXISTS products`,
      `CREATE SCHEMA IF NOT EXISTS promotions`,
      `CREATE SCHEMA IF NOT EXISTS b2b_credit`,
      `CREATE SCHEMA IF NOT EXISTS notifications`,
      `INSERT INTO products.reviews (id, product_id, knowledge_id, user_id, user_name, author_role, source, rating, comment, is_verified_purchase, created_at, updated_at)
       SELECT pt.id,
              COALESCE(pk.product_id, pt.product_id),
              pt.product_id,
              NULL,
              pt.author_name,
              pt.author_rank,
              'ADMIN_CURATED',
              LEAST(5, GREATEST(1, COALESCE(pt.rating, 5))),
              pt.comment,
              false,
              pt.created_at,
              pt.created_at
       FROM store.product_testimonials pt
       LEFT JOIN store.product_knowledge pk ON pk.id = pt.product_id
       ON CONFLICT (id) DO NOTHING`,
      `ALTER TABLE core_auth.users
        ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
        ADD COLUMN IF NOT EXISTS position VARCHAR(100),
        ADD COLUMN IF NOT EXISTS wa_marketing_opt_in BOOLEAN NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS last_marketing_wa_at TIMESTAMPTZ`,
      `ALTER TABLE core_auth.hni_profiles
        ADD COLUMN IF NOT EXISTS "totalPointsTP" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS pending_wa_notified BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS submitted_phone VARCHAR(40),
        ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30) DEFAULT 'VERIFIED',
        ADD COLUMN IF NOT EXISTS verification_notes TEXT,
        ADD COLUMN IF NOT EXISTS verification_candidates JSONB NOT NULL DEFAULT '[]'::jsonb`,
      `CREATE UNIQUE INDEX IF NOT EXISTS orders_slug_key ON orders.orders (slug) WHERE slug IS NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS orders_invoice_id_key ON orders.orders (invoice_id) WHERE invoice_id IS NOT NULL`,
      `ALTER TABLE store.delivery_methods
        ADD COLUMN IF NOT EXISTS base_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS base_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS estimated_time VARCHAR(80),
        ADD COLUMN IF NOT EXISTS estimated_days VARCHAR(80),
        ADD COLUMN IF NOT EXISTS destination_area VARCHAR(100),
        ADD COLUMN IF NOT EXISTS pricing_mode VARCHAR(30) NOT NULL DEFAULT 'FLAT',
        ADD COLUMN IF NOT EXISTS zone_rates JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS provider_code VARCHAR(40),
        ADD COLUMN IF NOT EXISTS delivery_category VARCHAR(40) NOT NULL DEFAULT 'SHIPPING_AGGREGATOR',
        ADD COLUMN IF NOT EXISTS origin_pool_name VARCHAR(150),
        ADD COLUMN IF NOT EXISTS origin_pool_address TEXT,
        ADD COLUMN IF NOT EXISTS pool_stops JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS travel_fee_mode VARCHAR(30) NOT NULL DEFAULT 'PREPAID'`,
      `ALTER TABLE store.purchase_orders
        ADD COLUMN IF NOT EXISTS supplier VARCHAR(255),
        ADD COLUMN IF NOT EXISTS total_items INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS items_json JSONB NOT NULL DEFAULT '[]'::jsonb`,
      `ALTER TABLE products.reviews
        ADD COLUMN IF NOT EXISTS knowledge_id VARCHAR(64),
        ADD COLUMN IF NOT EXISTS author_role VARCHAR(100),
        ADD COLUMN IF NOT EXISTS source VARCHAR(32) NOT NULL DEFAULT 'CUSTOMER'`,
      `ALTER TABLE products.reviews ALTER COLUMN user_id DROP NOT NULL`,
      `ALTER TABLE store.devices
        ADD COLUMN IF NOT EXISTS device_type TEXT`,
      `ALTER TABLE store.agents
        ADD COLUMN IF NOT EXISTS password_hash TEXT,
        ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS source_channel TEXT NOT NULL DEFAULT 'TIJARAH',
        ADD COLUMN IF NOT EXISTS is_registered_user BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS linked_user_id TEXT`,
      `ALTER TABLE store.audit_logs
        ADD COLUMN IF NOT EXISTS method VARCHAR(10),
        ADD COLUMN IF NOT EXISTS path TEXT,
        ADD COLUMN IF NOT EXISTS before_data JSONB,
        ADD COLUMN IF NOT EXISTS after_data JSONB,
        ADD COLUMN IF NOT EXISTS payload JSONB`,
      `CREATE TABLE IF NOT EXISTS store.outbox_events (
        id TEXT PRIMARY KEY,
        event_type VARCHAR(80) NOT NULL,
        dedupe_key VARCHAR(160) UNIQUE,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_error TEXT,
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_outbox_events_pending
        ON store.outbox_events (status, next_run_at)
        WHERE status = 'PENDING'`,
      `UPDATE orders.orders
        SET slug = LOWER(REGEXP_REPLACE("orderNumber", '[^a-zA-Z0-9]+', '-', 'g'))
        WHERE slug IS NULL AND "orderNumber" IS NOT NULL`,
    ];

    for (const stmt of bootstrapStatements) {
      try {
        await execSql(stmt);
      } catch (stmtErr: any) {
        console.warn("[schemaGuard] Bootstrap statement warning:", stmtErr?.message);
      }
    }

    const ddlStatements = [
      `INSERT INTO products.categories (id, name, slug) VALUES
        ('CAT-HERBAL', 'Perawatan & Herba', 'perawatan-herba'),
        ('CAT-NUTRISI', 'Nutrisi & Madu', 'nutrisi-madu'),
        ('CAT-MINUMAN', 'Minuman Sehat', 'minuman-sehat'),
        ('CAT-SUPLEMEN', 'Nutrisi & Suplemen', 'nutrisi-suplemen'),
        ('CAT-KAPSUL', 'Herbal Kapsul', 'herbal-kapsul'),
        ('CAT-TUBUH', 'Perawatan Tubuh', 'perawatan-tubuh')
       ON CONFLICT (name) DO NOTHING`,
      `INSERT INTO products.units (id, code, name) VALUES
        ('UNT-PCS', 'Pcs', 'Pcs / Buah'),
        ('UNT-BTL', 'Botol', 'Botol'),
        ('UNT-BOX', 'Box', 'Box / Kotak'),
        ('UNT-PCK', 'Pack', 'Pack / Bungkus'),
        ('UNT-SCH', 'Sachet', 'Sachet'),
        ('UNT-TUB', 'Tube', 'Tube')
       ON CONFLICT (code) DO NOTHING`,
      `CREATE UNIQUE INDEX IF NOT EXISTS news_slug_key ON store.news (slug) WHERE slug IS NOT NULL`,
      `UPDATE store.news
       SET slug = LOWER(REGEXP_REPLACE(title, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || SUBSTRING(id FROM 6)
       WHERE slug IS NULL OR slug = ''`,
      `INSERT INTO store.store_settings (id, store_name, store_tagline, is_open, tax_rate_percent, service_fee, min_order_amount, auto_cancel_minutes)
       VALUES ('default', 'BC HNI Bukittinggi 3', 'Pusat Produk Halal & Herbal Terpercaya', true, 0, 0, 0, 1440)
       ON CONFLICT (id) DO NOTHING`,
      `UPDATE store.news
       SET title_en = COALESCE(title_en, 'Daily Herbal Synergy Guide for Family Immunity'),
           summary_en = COALESCE(summary_en, 'A combination of Multiflora Honey, Extra Food, and Black Seed (Habbatussauda) to support daily immunity.'),
           content_en = COALESCE(content_en, 'Maintaining family health begins with balanced natural nutrition. HNI herbal products such as Multiflora Honey and Extra Food are formulated from wholesome halal ingredients to support daily vitality and immunity.')
       WHERE slug = 'panduan-sinergi-herbal-harian-imunitas' AND (title_en IS NULL OR title_en = '')`,
      `UPDATE store.news
       SET title_en = COALESCE(title_en, 'Seamless Agent Shopping & Automatic TP Points at Tijarah BC 3'),
           summary_en = COALESCE(summary_en, 'HNI agent partners can now enjoy automatic agent pricing, real-time QRIS/VA payments, and digital receipt history.'),
           content_en = COALESCE(content_en, 'The Tijarah BC HNI 3 Bukittinggi platform is built to simplify transactions for both agent partners and general customers. Simply link your HNI Agent ID in the Profile menu to unlock special agent pricing and automatic TP point calculation.')
       WHERE slug = 'kemudahan-belanja-agen-poin-tp-tijarah' AND (title_en IS NULL OR title_en = '')`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_pk_product_id ON store.product_knowledge(product_id) WHERE product_id IS NOT NULL`,
      // Indexes linking Supabase auth.users, core_auth.users, and store.agents
      `CREATE INDEX IF NOT EXISTS idx_core_auth_users_email_lower ON core_auth.users (LOWER(email))`,
      `CREATE INDEX IF NOT EXISTS idx_store_agents_linked_user_id ON store.agents (linked_user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_store_agents_email_lower ON store.agents (LOWER(email))`,
      `CREATE INDEX IF NOT EXISTS idx_hni_profiles_user_id ON core_auth.hni_profiles ("userId")`,
      // Trigger to sync Supabase auth.users inserts into core_auth.users
      `CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO core_auth.users (
    id,
    email,
    "fullName",
    "phoneNumber",
    "passwordHash",
    "userType",
    "createdAt",
    "updatedAt"
  )
  VALUES (
    new.id::text,
    new.email,
    COALESCE(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      split_part(new.email, '@', 1),
      'User'
    ),
    NULLIF(new.raw_user_meta_data->>'phone_number', ''),
    '',
    'CUSTOMER',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    "fullName" = COALESCE(EXCLUDED."fullName", core_auth.users."fullName"),
    "email" = EXCLUDED."email",
    "updatedAt" = NOW();

  RETURN new;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_user failed: %', SQLERRM;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER`,
      `GRANT USAGE ON SCHEMA core_auth TO postgres, service_role, anon, authenticated`,
      `GRANT ALL ON ALL TABLES IN SCHEMA core_auth TO postgres, service_role, anon, authenticated`,
      `DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users`,
      `CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW EXECUTE FUNCTION public.handle_new_user()`,
      // Backfill existing auth.users rows missing from core_auth.users
      `INSERT INTO core_auth.users (id, email, "fullName", "phoneNumber", "passwordHash", "userType", "createdAt", "updatedAt")
       SELECT
         au.id::text,
         au.email,
         COALESCE(au.raw_user_meta_data->>'full_name', au.raw_user_meta_data->>'name', split_part(au.email, '@', 1), 'User'),
         NULLIF(au.raw_user_meta_data->>'phone_number', ''),
         '',
         'CUSTOMER',
         COALESCE(au.created_at, NOW()),
         NOW()
       FROM auth.users au
       WHERE au.email IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM core_auth.users cu
           WHERE cu.id = au.id::text OR LOWER(cu.email) = LOWER(au.email)
         )
       ON CONFLICT DO NOTHING`,
    ];

    for (const stmt of ddlStatements) {
      try {
        await execSql(stmt);
      } catch (stmtErr: any) {
        console.warn("[schemaGuard] Statement warning:", stmtErr?.message);
      }
    }

    await ensureRbacSeeded();
  } catch (err: any) {
    console.warn("[schemaGuard] Skipped schema guard:", err?.message);
  } finally {
    if (directClient) {
      await directClient.end().catch(() => {});
    }
  }
}
