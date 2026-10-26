-- MASTER DATABASE MIGRATION: 046
-- Purpose: Group everything ticket-related under Ticket Management, placed
-- right after Dashboard:
--   All Tickets · Ticket Categories · SLA Policies · Support Hours (new)
-- Existing menu/submenu keys are unchanged, so current grants keep working.

UPDATE platform_navigation_menus
SET sort_order = 5, is_active = true
WHERE menu_key = 'ticket_management';

INSERT INTO platform_navigation_submenus (menu_key, submenu_key, submenu_label, submenu_path, sort_order, is_active)
SELECT 'ticket_management', 'support_hours', 'Support Hours', '/platform/support-hours', 40, true
WHERE EXISTS (SELECT 1 FROM platform_navigation_menus WHERE menu_key = 'ticket_management')
ON CONFLICT (menu_key, submenu_key) DO UPDATE SET
  submenu_label = EXCLUDED.submenu_label,
  submenu_path = EXCLUDED.submenu_path,
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Whoever could view SLA Policies may view Support Hours (same SLA area).
INSERT INTO platform_user_navigation_permissions (platform_user_id, menu_key, submenu_key, action_code)
SELECT platform_user_id, 'ticket_management', 'support_hours', 'view'
FROM platform_user_navigation_permissions
WHERE menu_key = 'ticket_management' AND submenu_key = 'sla_policies' AND action_code = 'view'
ON CONFLICT DO NOTHING;
