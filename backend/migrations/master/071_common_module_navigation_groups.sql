BEGIN;

-- Keep each workspace management area expandable in Module Management.
UPDATE public.module_definitions
   SET configuration = COALESCE(configuration, '{}'::jsonb) ||
         '{"navigation_key":"users","route":"/module/users/add","icon":"users","industries":["all"]}'::jsonb,
       updated_at = NOW()
 WHERE code = 'user_management';

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
SELECT gen_random_uuid(), child.name, child.code, child.description, 'core', 'COMMON', false, true,
       parent.id, child.sort_order, child.configuration::jsonb
  FROM public.module_definitions parent
 CROSS JOIN (VALUES
   ('Add Users','user_management_add_users','Create and manage workspace users.',1,'{"navigation_key":"add-users","route":"/module/users/add"}'),
   ('Create Hierarchy','user_management_hierarchy','Create roles and reporting hierarchy.',2,'{"navigation_key":"create-hierarchy","route":"/module/users/roles"}'),
   ('Access Policies','user_management_access_policies','Configure role and user menu, action, and record-scope access.',3,'{"navigation_key":"access-policies","route":"/module/users/access-policies"}')
 ) AS child(name,code,description,sort_order,configuration)
 WHERE parent.code='user_management'
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name,
  description=EXCLUDED.description,
  module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code,
  is_core=false,
  active=true,
  parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
VALUES
  (gen_random_uuid(),'Settings','workspace_settings','Workspace profile, master data, and integrations settings.','core','COMMON',false,true,NULL,20,
   '{"navigation_key":"settings","route":"/module/settings/master-data","icon":"settings","industries":["all"]}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, is_core=false, active=true, parent_id=NULL,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
SELECT gen_random_uuid(), child.name, child.code, child.description, 'core', 'COMMON', false, true,
       parent.id, child.sort_order, child.configuration::jsonb
  FROM public.module_definitions parent
 CROSS JOIN (VALUES
   ('Company Profile','workspace_settings_company','Manage workspace company details.',1,'{"navigation_key":"company","route":"/module/settings/company"}'),
   ('Master Data','workspace_settings_master_data','Manage reusable workspace master data.',2,'{"navigation_key":"master-data","route":"/module/settings/master-data"}'),
   ('Integrations','workspace_settings_integrations','Configure workspace integrations and providers.',3,'{"navigation_key":"integrations","route":"/module/settings/integrations"}')
 ) AS child(name,code,description,sort_order,configuration)
 WHERE parent.code='workspace_settings'
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, is_core=false, active=true, parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
VALUES
  (gen_random_uuid(),'Ticket Management','tenant_ticket_management','View and create support tickets for the workspace.','core','COMMON',false,true,NULL,30,
   '{"navigation_key":"support","route":"/support/tickets","icon":"support","industries":["all"]}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, is_core=false, active=true, parent_id=NULL,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

INSERT INTO public.module_definitions
  (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
SELECT gen_random_uuid(), child.name, child.code, child.description, 'core', 'COMMON', false, true,
       parent.id, child.sort_order, child.configuration::jsonb
  FROM public.module_definitions parent
 CROSS JOIN (VALUES
   ('All Tickets','tenant_ticket_management_all','View and manage workspace support tickets.',1,'{"navigation_key":"all-tickets","route":"/support/tickets"}'),
   ('Create Ticket','tenant_ticket_management_create','Create a support ticket for the workspace.',2,'{"navigation_key":"create-ticket","route":"/support/tickets/create"}')
 ) AS child(name,code,description,sort_order,configuration)
 WHERE parent.code='tenant_ticket_management'
ON CONFLICT (code) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, module_type=EXCLUDED.module_type,
  category_code=EXCLUDED.category_code, is_core=false, active=true, parent_id=EXCLUDED.parent_id,
  sort_order=EXCLUDED.sort_order,
  configuration=COALESCE(public.module_definitions.configuration,'{}'::jsonb)||EXCLUDED.configuration,
  updated_at=NOW();

COMMIT;
