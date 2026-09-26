DELETE FROM platform_user_navigation_permissions
WHERE menu_key = 'settings' AND submenu_key = 'add_modules';

DELETE FROM platform_navigation_menus
WHERE menu_key = 'settings';
