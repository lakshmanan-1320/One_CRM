-- Tenant Core Migration 054: Seed tenant-overridable Leads operational choices.
INSERT INTO tenant_settings (setting_key, setting_value)
VALUES
  ('lead_call_outcomes', '[{"value":"Connected","label":"Connected"},{"value":"Left Voicemail","label":"Left Voicemail"},{"value":"No Answer","label":"No Answer"},{"value":"Busy","label":"Busy"},{"value":"Wrong Number","label":"Wrong Number"}]'::jsonb),
  ('lead_interaction_types', '[{"value":"call","label":"Phone Call"},{"value":"email","label":"Email"},{"value":"meeting","label":"Meeting / Demo"},{"value":"whatsapp","label":"WhatsApp / SMS"}]'::jsonb),
  ('lead_followup_priorities', '[{"value":"low","label":"Low"},{"value":"medium","label":"Medium"},{"value":"high","label":"High"},{"value":"urgent","label":"Urgent"}]'::jsonb),
  ('lead_snooze_reasons', '[{"value":"Client requested reschedule","label":"Client requested reschedule"},{"value":"Lead out of office","label":"Lead out of office"},{"value":"Waiting for internal approval","label":"Waiting for internal approval"},{"value":"Budget cycle pending","label":"Budget cycle pending"},{"value":"Other","label":"Other reason"}]'::jsonb),
  ('lead_snooze_presets', '[{"value":"15m","label":"15 minutes","minutes":15},{"value":"1h","label":"1 hour","minutes":60},{"value":"1d","label":"1 day","minutes":1440},{"value":"1w","label":"1 week","minutes":10080}]'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
