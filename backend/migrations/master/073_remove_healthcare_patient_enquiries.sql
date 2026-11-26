BEGIN;

-- Patient Enquiries is no longer part of the Healthcare module catalogue.
-- Remove existing assignments before deleting the catalogue entry; the
-- tenant feature foreign key also nulls any remaining module_id references.
DELETE FROM public.tenant_features
 WHERE feature_code = 'hc_patient_enquiries';

DELETE FROM public.module_definitions
 WHERE code = 'hc_patient_enquiries';

COMMIT;
