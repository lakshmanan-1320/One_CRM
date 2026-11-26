-- Standard record actions used by the Activities APIs need explicit scopes.
-- Keep these separate from navigation grants: navigation controls page actions,
-- while these permissions control which users' records an action can affect.
INSERT INTO permissions(permission_code,module_name,action_name,description,allowed_scopes,is_system)
VALUES
  ('tasks.view','tasks','view','View tasks within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('tasks.create','tasks','create','Create tasks within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('tasks.edit','tasks','edit','Edit tasks within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('tasks.delete','tasks','delete','Delete tasks within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('activities.view','activities','view','View activities within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('activities.create','activities','create','Create activities within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('activities.edit','activities','edit','Edit activities within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('activities.delete','activities','delete','Delete activities within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('calls.view','calls','view','View call records within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('calls.create','calls','create','Create call records within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('calls.edit','calls','edit','Edit call records within the selected record scope.','["own","team","all"]'::jsonb,true),
  ('calls.delete','calls','delete','Delete call records within the selected record scope.','["own","team","all"]'::jsonb,true)
ON CONFLICT(permission_code) DO NOTHING;
