-- Remove the retired Route & Beat Planning submenu from existing workspaces.
DELETE FROM client_navigation_submenus
 WHERE menu_key = 'field_sales' AND submenu_key = 'route-beat-planning';
