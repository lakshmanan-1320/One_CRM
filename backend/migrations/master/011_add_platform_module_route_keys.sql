-- Bind a platform model to the API resource it controls.
ALTER TABLE platform_modules ADD COLUMN IF NOT EXISTS route_key VARCHAR(100);
UPDATE platform_modules SET route_key = CASE module_code WHEN 'client_management' THEN 'clients' WHEN 'user_management' THEN 'users' ELSE route_key END WHERE route_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_modules_route_key ON platform_modules(route_key) WHERE route_key IS NOT NULL;