-- Normalize legacy integer module IDs to UUIDs.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$
DECLARE pm_type text; pp_type text; missing_count integer; fk record;
BEGIN
  SELECT data_type INTO pm_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'platform_modules' AND column_name = 'module_id';
  SELECT data_type INTO pp_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'platform_permissions' AND column_name = 'module_id';
  IF pm_type IS NULL OR pp_type IS NULL THEN RAISE EXCEPTION 'platform module tables are missing module_id'; END IF;
  FOR fk IN SELECT conname FROM pg_constraint WHERE contype = 'f' AND conrelid = 'platform_permissions'::regclass LOOP
    EXECUTE format('ALTER TABLE platform_permissions DROP CONSTRAINT %I', fk.conname);
  END LOOP;
  IF pm_type <> 'uuid' THEN
    ALTER TABLE platform_modules ADD COLUMN module_id_uuid uuid DEFAULT gen_random_uuid();
    UPDATE platform_modules SET module_id_uuid = gen_random_uuid() WHERE module_id_uuid IS NULL;
    ALTER TABLE platform_modules ALTER COLUMN module_id_uuid SET NOT NULL;
    ALTER TABLE platform_modules DROP CONSTRAINT IF EXISTS platform_modules_pkey;
    ALTER TABLE platform_modules DROP COLUMN module_id;
    ALTER TABLE platform_modules RENAME COLUMN module_id_uuid TO module_id;
    ALTER TABLE platform_modules ALTER COLUMN module_id SET DEFAULT gen_random_uuid();
    ALTER TABLE platform_modules ADD PRIMARY KEY (module_id);
    UPDATE platform_permissions pp SET module_id = pm.module_id FROM platform_modules pm WHERE split_part(pp.permission_code, '.', 1) = pm.module_code;
  ELSIF pp_type <> 'uuid' THEN
    ALTER TABLE platform_permissions ADD COLUMN module_id_uuid uuid;
    UPDATE platform_permissions pp SET module_id_uuid = pm.module_id FROM platform_modules pm WHERE split_part(pp.permission_code, '.', 1) = pm.module_code;
    SELECT count(*) INTO missing_count FROM platform_permissions WHERE module_id_uuid IS NULL;
    IF missing_count > 0 THEN RAISE EXCEPTION 'Cannot map % platform permissions', missing_count; END IF;
    ALTER TABLE platform_permissions ALTER COLUMN module_id_uuid SET NOT NULL;
    ALTER TABLE platform_permissions DROP COLUMN module_id;
    ALTER TABLE platform_permissions RENAME COLUMN module_id_uuid TO module_id;
  END IF;
  SELECT count(*) INTO missing_count FROM platform_permissions pp WHERE NOT EXISTS (SELECT 1 FROM platform_modules pm WHERE pm.module_id = pp.module_id);
  IF missing_count > 0 THEN RAISE EXCEPTION 'Cannot map % platform permissions', missing_count; END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_platform_permissions_module ON platform_permissions (module_id);
ALTER TABLE platform_permissions ADD CONSTRAINT fk_platform_permissions_module FOREIGN KEY (module_id) REFERENCES platform_modules(module_id) ON DELETE CASCADE;
