BEGIN;

DELETE FROM public.tenant_features
 WHERE feature_code = 'hc_referral_management';

DELETE FROM public.module_definitions
 WHERE code = 'hc_referral_management';

COMMIT;
