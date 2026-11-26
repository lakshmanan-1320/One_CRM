-- Field Sales customer master with scoped ownership and soft activation.
CREATE TABLE IF NOT EXISTS field_force_customers (
  customer_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name VARCHAR(180) NOT NULL,
  shop_name VARCHAR(180) NOT NULL,
  email VARCHAR(254) NOT NULL,
  address TEXT NOT NULL,
  pincode VARCHAR(20) NOT NULL,
  mobile_number VARCHAR(30) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_field_force_customers_owner_status
  ON field_force_customers(created_by, is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_force_customers_shop_name
  ON field_force_customers(LOWER(shop_name));

INSERT INTO client_navigation_submenus(menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active)
VALUES ('field_sales','customers','Customers','/module/field-sales/customers',2,true)
ON CONFLICT (menu_key,submenu_key) DO UPDATE SET
  submenu_label=EXCLUDED.submenu_label,submenu_path=EXCLUDED.submenu_path,
  sort_order=EXCLUDED.sort_order,is_active=true;

UPDATE client_navigation_submenus SET sort_order=3 WHERE menu_key='field_sales' AND submenu_key='field-team';
UPDATE client_navigation_submenus SET sort_order=4 WHERE menu_key='field_sales' AND submenu_key='gps-location-tracking';
UPDATE client_navigation_submenus SET sort_order=5 WHERE menu_key='field_sales' AND submenu_key='visits-check-in';
UPDATE client_navigation_submenus SET sort_order=6 WHERE menu_key='field_sales' AND submenu_key='route-beat-planning';
UPDATE client_navigation_submenus SET sort_order=7 WHERE menu_key='field_sales' AND submenu_key='field-attendance';
UPDATE client_navigation_submenus SET sort_order=8 WHERE menu_key='field_sales' AND submenu_key='expense-management';
UPDATE client_navigation_submenus SET sort_order=9 WHERE menu_key='field_sales' AND submenu_key='field-reports';
UPDATE client_navigation_submenus SET sort_order=10 WHERE menu_key='field_sales' AND submenu_key='field-force-settings';
