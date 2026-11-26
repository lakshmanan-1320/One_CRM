BEGIN;

-- User Management: expandable group with independently assignable pages.
UPDATE client_navigation_menus
   SET menu_label='User Management', menu_path='/module/users/add', icon='users',
       module_code='user_management', is_active=true
 WHERE menu_key='users';

UPDATE client_navigation_submenus
   SET module_code='user_management_add_users'
 WHERE menu_key='users' AND submenu_key='add-users';
UPDATE client_navigation_submenus
   SET module_code='user_management_hierarchy'
 WHERE menu_key='users' AND submenu_key='create-hierarchy';

INSERT INTO client_navigation_submenus
  (menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active,module_code)
VALUES ('users','access-policies','Access Policies','/module/users/access-policies',3,true,'user_management_access_policies')
ON CONFLICT (menu_key,submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label, submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order, is_active=true, module_code=EXCLUDED.module_code;

-- Workspace Settings: company, master data, and integrations pages.
INSERT INTO client_navigation_menus
  (menu_key,menu_label,menu_path,icon,sort_order,is_active,module_code)
VALUES ('settings','Settings','/module/settings/master-data','settings',15,true,'workspace_settings')
ON CONFLICT (menu_key) DO UPDATE SET
  menu_label=EXCLUDED.menu_label, menu_path=EXCLUDED.menu_path, icon=EXCLUDED.icon,
  sort_order=EXCLUDED.sort_order, is_active=true, module_code=EXCLUDED.module_code;

INSERT INTO client_navigation_submenus
  (menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active,module_code)
VALUES
  ('settings','company','Company Profile','/module/settings/company',1,true,'workspace_settings_company'),
  ('settings','master-data','Master Data','/module/settings/master-data',2,true,'workspace_settings_master_data'),
  ('settings','integrations','Integrations','/module/settings/integrations',3,true,'workspace_settings_integrations')
ON CONFLICT (menu_key,submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label, submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order, is_active=true, module_code=EXCLUDED.module_code;

-- Client Ticket Management is separate from the platform's own ticket console.
UPDATE client_navigation_menus
   SET menu_label='Ticket Management', menu_path='/support/tickets', icon='support',
       module_code='tenant_ticket_management', is_active=true
 WHERE menu_key='support';

UPDATE client_navigation_submenus
   SET module_code='tenant_ticket_management_all'
 WHERE menu_key='support' AND submenu_key='all-tickets';
UPDATE client_navigation_submenus
   SET module_code='tenant_ticket_management_create'
 WHERE menu_key='support' AND submenu_key='create-ticket';

INSERT INTO schema_migrations (migration_name)
VALUES ('089_common_module_navigation_groups')
ON CONFLICT (migration_name) DO NOTHING;

COMMIT;
