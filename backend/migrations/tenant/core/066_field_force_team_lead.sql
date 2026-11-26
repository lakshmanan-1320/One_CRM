-- Optional field team lead, selected from the team's active members.
ALTER TABLE field_force_teams
  ADD COLUMN IF NOT EXISTS lead_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;
