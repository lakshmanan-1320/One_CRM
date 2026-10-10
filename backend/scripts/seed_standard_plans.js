/**
 * backend/scripts/seed_standard_plans.js
 *
 * Seeds standard commercial packages into `public.plans` table in Master DB.
 * Allows Module Management to work with database-configured packages (Starter, Professional, Enterprise).
 */

const { Pool } = require('pg');
require('dotenv').config({ path: __dirname + '/../.env' });

const MASTER_DATABASE_URL = process.env.MASTER_DATABASE_URL;
if (!MASTER_DATABASE_URL) {
  console.error('ERROR: MASTER_DATABASE_URL is not set');
  process.exit(1);
}

const pool = new Pool({ connectionString: MASTER_DATABASE_URL });

const STANDARD_PLANS = [
  {
    name: 'Starter Plan',
    code: 'starter',
    description: 'Essential CRM for small teams with Lead Management, Contacts, and Activities.',
    price: 1999,
    billing_cycle: 'monthly',
    user_limit: 5,
    storage_limit_mb: 5120,
    module_access: ['lead_management', 'contacts_accounts', 'activities'],
    limits: { max_leads: 5000, max_contacts: 2500 },
    is_active: true,
  },
  {
    name: 'Professional Plan',
    code: 'professional',
    description: 'Complete Sales CRM with Pipeline, Pricing, Discounts, and Sales Intelligence.',
    price: 5999,
    billing_cycle: 'monthly',
    user_limit: 25,
    storage_limit_mb: 25600,
    module_access: [
      'lead_management',
      'contacts_accounts',
      'activities',
      'opportunity_management',
      'pricing_discounts',
      'sales_reports',
    ],
    limits: { max_leads: 50000, max_contacts: 25000 },
    is_active: true,
  },
  {
    name: 'Enterprise Plan',
    code: 'enterprise',
    description: 'Full-scale Enterprise CRM with Advanced Analytics, Team Targets, and AI Assistant.',
    price: 12999,
    billing_cycle: 'monthly',
    user_limit: 100,
    storage_limit_mb: 102400,
    module_access: [
      'lead_management',
      'contacts_accounts',
      'activities',
      'opportunity_management',
      'pricing_discounts',
      'sales_reports',
      'team_targets',
      'ai_sales_assistant',
    ],
    limits: { max_leads: 500000, max_contacts: 250000 },
    is_active: true,
  },
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    console.log('[seed_standard_plans] Upserting standard plans...');

    for (const plan of STANDARD_PLANS) {
      await client.query(
        `
        INSERT INTO public.plans (
          name, code, description, price, billing_cycle,
          user_limit, storage_limit_mb, module_access, limits, is_active, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, NOW())
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          description = EXCLUDED.description,
          price = EXCLUDED.price,
          billing_cycle = EXCLUDED.billing_cycle,
          user_limit = EXCLUDED.user_limit,
          storage_limit_mb = EXCLUDED.storage_limit_mb,
          module_access = EXCLUDED.module_access,
          limits = EXCLUDED.limits,
          is_active = EXCLUDED.is_active,
          updated_at = NOW();
        `,
        [
          plan.name,
          plan.code,
          plan.description,
          plan.price,
          plan.billing_cycle,
          plan.user_limit,
          plan.storage_limit_mb,
          JSON.stringify(plan.module_access),
          JSON.stringify(plan.limits),
          plan.is_active,
        ]
      );
      console.log(`  ✓ Plan: ${plan.name} (${plan.code})`);
    }

    const profPlan = await client.query(`SELECT id FROM public.plans WHERE code = 'professional' LIMIT 1`);
    const profId = profPlan.rows[0]?.id;

    if (profId) {
      const tenants = await client.query(`SELECT tenant_id, tenant_name FROM public.tenants`);
      for (const t of tenants.rows) {
        // Check if tenant already has an active subscription
        const existingSub = await client.query(
          `SELECT id FROM public.subscriptions WHERE tenant_id = $1 LIMIT 1`,
          [t.tenant_id]
        );
        if (!existingSub.rowCount) {
          await client.query(
            `
            INSERT INTO public.subscriptions (
              tenant_id, plan_id, status, starts_at, ends_at, created_at, updated_at
            )
            VALUES ($1, $2, 'active', NOW(), NOW() + INTERVAL '1 year', NOW(), NOW());
            `,
            [t.tenant_id, profId]
          );
        }
      }
      console.log(`  ✓ Checked/assigned plans for ${tenants.rows.length} existing tenants`);
    }

    await client.query('COMMIT');
    console.log('[seed_standard_plans] Successfully seeded standard plans.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[seed_standard_plans] Failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
