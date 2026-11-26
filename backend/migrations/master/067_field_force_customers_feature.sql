BEGIN;

UPDATE public.module_definitions
   SET sort_order=sort_order+1,updated_at=NOW()
 WHERE parent_id=(SELECT id FROM public.module_definitions WHERE code='field_sales')
   AND sort_order>=2 AND code<>'field_sales_customers';

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
VALUES
  (gen_random_uuid(),'Field Sales Customers','field_sales_customers','Customer and shop directory for field sales, including contact and location details.','industry','INDUSTRY',false,true,(SELECT id FROM public.module_definitions WHERE code='field_sales'),2,'{"navigation_key":"customers","route":"/module/field-sales/customers"}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name,description=EXCLUDED.description,module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code,active=true,parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

-- Enable the new page for workspaces already using Field Force Management.
INSERT INTO public.tenant_features(tenant_id,module_id,feature_code,enabled,source,configuration)
SELECT DISTINCT tf.tenant_id,customer_feature.id,customer_feature.code,true,
       COALESCE(tf.source,'CUSTOM'),COALESCE(tf.configuration,'{}'::jsonb)
  FROM public.tenant_features tf
  JOIN public.module_definitions customer_feature ON customer_feature.code='field_sales_customers'
 WHERE tf.enabled=true
   AND tf.feature_code IN ('field_sales','field_sales_dashboard','field_sales_team','field_sales_gps',
      'field_sales_visits','field_sales_routes','field_sales_attendance','field_sales_expenses','field_sales_reports','field_sales_settings')
ON CONFLICT(tenant_id,feature_code) DO NOTHING;

COMMIT;
