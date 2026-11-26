-- Remove the Tasks and Calls pages from tenant navigation and access policies.
DELETE FROM client_user_navigation_permissions
WHERE menu_key IN ('tasks', 'calls')
   OR (menu_key = 'activities' AND submenu_key IN ('tasks', 'due-today', 'completed', 'calls', 'scheduled', 'call-history', 'call_history'));

DELETE FROM role_navigation_permissions
WHERE menu_key IN ('tasks', 'calls')
   OR (menu_key = 'activities' AND submenu_key IN ('tasks', 'due-today', 'completed', 'calls', 'scheduled', 'call-history', 'call_history'));

DELETE FROM client_navigation_submenus
WHERE menu_key = 'activities'
  AND submenu_key IN ('tasks', 'due-today', 'completed', 'calls', 'scheduled', 'call-history', 'call_history');

DELETE FROM client_navigation_menus
WHERE menu_key IN ('tasks', 'calls');
