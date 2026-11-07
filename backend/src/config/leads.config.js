/**
 * src/config/leads.config.js
 *
 * Single source of truth for Leads operational limits and navigation mappings.
 * Default values can be overridden via environment variables or tenant configuration.
 */

module.exports = {
  defaultPageSize: parseInt(process.env.LEADS_DEFAULT_PAGE_SIZE, 10) || 25,
  maxPageSize: parseInt(process.env.LEADS_MAX_PAGE_SIZE, 10) || 200,
  maxImportBatchSize: parseInt(process.env.LEADS_MAX_IMPORT_BATCH_SIZE, 10) || 100,
  maxDuplicateMatches: parseInt(process.env.LEADS_MAX_DUPLICATE_MATCHES, 10) || 10,
  permissionToNavActionMap: {
    assign: 'edit',
    convert: 'edit',
    import: 'create',
    manage_sources: 'edit',
    manage_rules: 'edit',
    manage_forms: 'edit',
    manage_form: 'edit',
    manage_integrations: 'edit',
    view_integration_events: 'view',
    view_integration_logs: 'view',
    update: 'edit',
  },

  // Operational Configuration Dictionaries
  callOutcomes: [
    { value: 'Connected', label: 'Connected' },
    { value: 'Left Voicemail', label: 'Left Voicemail' },
    { value: 'No Answer', label: 'No Answer' },
    { value: 'Busy', label: 'Busy' },
    { value: 'Wrong Number', label: 'Wrong Number' }
  ],

  interactionTypes: [
    { value: 'call', label: 'Phone Call' },
    { value: 'email', label: 'Email' },
    { value: 'meeting', label: 'Meeting / Demo' },
    { value: 'whatsapp', label: 'WhatsApp / SMS' }
  ],

  followupPriorities: [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
    { value: 'urgent', label: 'Urgent' }
  ],

  snoozeReasons: [
    { value: 'Client requested reschedule', label: 'Client requested reschedule' },
    { value: 'Lead out of office', label: 'Lead out of office' },
    { value: 'Waiting for internal approval', label: 'Waiting for internal approval' },
    { value: 'Budget cycle pending', label: 'Budget cycle pending' },
    { value: 'Other', label: 'Other reason' }
  ],

  snoozePresets: [
    { value: '15m', label: '15 minutes', minutes: 15 },
    { value: '1h', label: '1 hour', minutes: 60 },
    { value: '1d', label: '1 day', minutes: 1440 },
    { value: '1w', label: '1 week', minutes: 10080 }
  ],

  reminderOptions: [
    { value: '15_minutes', label: '15 minutes before' },
    { value: '1_hour', label: '1 hour before' },
    { value: '1_day', label: '1 day before' },
    { value: 'none', label: 'No reminder' }
  ]
};
