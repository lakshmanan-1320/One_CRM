async function listEntities(auth, table, visibleClause, visibleParams = [], { client } = {}) {
  const allowedTables = ['leads', 'contacts', 'accounts', 'deals', 'tasks', 'calls'];
  if (!allowedTables.includes(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }

  const pool = client || auth.tenantPool;
  if (!pool) {
    return { rows: [] };
  }

  const sql = table === 'tasks'
    ? `SELECT t.*, t.task_id AS id,
         assignee.user_name AS assigned_to_name,
         creator.user_name AS created_by_name
       FROM tasks t
       LEFT JOIN users assignee ON assignee.user_id = t.assigned_to
       LEFT JOIN users creator ON creator.user_id = t.created_by
       WHERE (${visibleClause.replaceAll('assigned_to', 't.assigned_to')})
       ORDER BY t.created_at DESC LIMIT 200`
    : table === 'leads'
      ? `SELECT l.*, l.lead_id AS id, lt.name AS lead_type_name,
                lead_owner.user_name AS assigned_to_name,
                COALESCE(l.custom_fields->>'location', l.custom_fields->>'city',
                         l.custom_fields->'address'->>'city', contact.custom_fields->>'location',
                         contact.custom_fields->>'city', contact.custom_fields->'address'->>'city') AS location
         FROM leads l
         LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
         LEFT JOIN users lead_owner ON lead_owner.user_id = l.owner_user_id
         LEFT JOIN contacts contact ON contact.contact_id = l.contact_id
         WHERE (${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})
         ORDER BY l.created_at DESC LIMIT 200`
      : table === 'calls'
        ? `SELECT call_record.*, call_record.call_id AS id,
             COALESCE(contact.name, lead.name) AS participant_name,
             CASE WHEN call_record.contact_id IS NOT NULL THEN 'contact' WHEN call_record.lead_id IS NOT NULL THEN 'lead' END AS participant_type,
             COALESCE(linked_contact.name, linked_lead.name, linked_lead_type.name) AS linked_to_name,
             caller.user_name AS logged_by_name
           FROM calls call_record
           LEFT JOIN contacts contact ON contact.contact_id = call_record.contact_id
           LEFT JOIN leads lead ON lead.lead_id = call_record.lead_id
           LEFT JOIN contacts linked_contact ON call_record.entity_type = 'contact' AND linked_contact.contact_id = call_record.entity_id
           LEFT JOIN leads linked_lead ON call_record.entity_type = 'lead' AND linked_lead.lead_id = call_record.entity_id
           LEFT JOIN lead_types linked_lead_type ON call_record.entity_type = 'lead_type' AND linked_lead_type.lead_type_id = call_record.entity_id
           LEFT JOIN users caller ON caller.user_id = call_record.user_id
           WHERE (${visibleClause})
           ORDER BY call_record.started_at DESC NULLS LAST, call_record.created_at DESC LIMIT 200`
      : `SELECT * FROM ${table} WHERE (${visibleClause}) ORDER BY created_at DESC LIMIT 200`;
  return pool.query(sql, visibleParams);
}

async function listLeadTypes(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { rows: [] };
  return pool.query('SELECT lead_type_id, type_code, name FROM lead_types WHERE active ORDER BY name');
}

async function listCallOptions(auth, contactVisibility, leadVisibility, { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { contacts: [], leads: [] };
  const [contacts, leads, users, leadTypes] = await Promise.all([
    pool.query(
      `SELECT contact.contact_id AS id, contact.name, contact.email, COALESCE(contact.phone, contact.mobile) AS phone,
              related_lead.lead_type_id
       FROM contacts contact
       LEFT JOIN LATERAL (
         SELECT lead.lead_type_id FROM leads lead
         WHERE lead.contact_id = contact.contact_id
         ORDER BY lead.updated_at DESC NULLS LAST, lead.created_at DESC LIMIT 1
       ) related_lead ON TRUE
       WHERE (${contactVisibility.clause}) ORDER BY contact.name LIMIT 500`,
      contactVisibility.params
    ),
    pool.query(
      `SELECT lead.lead_id AS id, lead.name, lead.email, lead.phone, lead.lead_type_id FROM leads lead
       WHERE (${leadVisibility.clause}) ORDER BY lead.name LIMIT 500`,
      leadVisibility.params
    ),
    pool.query('SELECT user_id AS id, user_name AS name FROM users ORDER BY user_name'),
    pool.query('SELECT lead_type_id AS id, type_code, name FROM lead_types WHERE active ORDER BY name'),
  ]);
  return { contacts: contacts.rows, leads: leads.rows, users: users.rows, leadTypes: leadTypes.rows };
}

module.exports = {
  listEntities,
  listLeadTypes,
  listCallOptions
};

