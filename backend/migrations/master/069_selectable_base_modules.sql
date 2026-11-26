BEGIN;

-- BASE is a module category, not an unconditional entitlement. Clients should
-- receive only BASE modules explicitly enabled in tenant_features.
UPDATE public.module_definitions
   SET is_core = false,
       updated_at = NOW()
 WHERE category_code = 'BASE'
   AND code = 'lead_management';

COMMIT;
