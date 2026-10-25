async function createLead(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO leads(
      name, email, phone, source, status, owner_user_id,
      contact_id, account_id, custom_fields, captured_at, lead_type_id
    )
    VALUES($1, $2, $3, $4, COALESCE($5, 'new'), $6, $7, $8, $9, now(), $10)
    RETURNING *, lead_id AS id
  `;
  const owner = data.ownerUserId || auth.userId;
  const params = [
    data.name,
    data.email || null,
    data.phone || null,
    data.source || null,
    data.status || null,
    owner,
    data.contactId || null,
    data.accountId || null,
    JSON.stringify(data.customFields || {}),
    data.leadTypeId || null
  ];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

async function updateLead(auth, id, data, visibleClause, visibleParams = [], { client } = {}) {
  const values = [
    id,
    data.name ?? null,
    data.email ?? null,
    data.phone ?? null,
    data.source ?? null,
    data.status ?? null,
    data.ownerUserId ?? null,
    data.leadTypeId ?? null,
    data.customFields ? JSON.stringify(data.customFields) : null
  ];

  const sql = `
    UPDATE leads
    SET name = COALESCE($2, name),
        email = COALESCE($3, email),
        phone = COALESCE($4, phone),
        source = COALESCE($5, source),
        status = COALESCE($6, status),
        owner_user_id = COALESCE($7, owner_user_id),
        lead_type_id = COALESCE($8, lead_type_id),
        custom_fields = COALESCE($9, custom_fields),
        updated_at = now()
    WHERE lead_id = $1 AND (${visibleClause})
    RETURNING *, lead_id AS id
  `;
  const allParams = [...values, ...visibleParams];
  const pool = client || auth.tenantPool;
  return pool.query(sql, allParams);
}

async function deleteLead(auth, id, visibleClause, visibleParams = [], { client } = {}) {
  const sql = `DELETE FROM leads WHERE lead_id = $1 AND (${visibleClause}) RETURNING lead_id AS id`;
  const params = [id, ...visibleParams];
  const pool = client || auth.tenantPool;
  return pool.query(sql, params);
}

async function getLeadTimeline(auth, id, visibility) {
  const lead = await auth.tenantPool.query(
    `SELECT l.lead_id AS id, l.name, l.email, l.phone, l.status, l.source,
            l.score, l.custom_fields, l.created_at, l.updated_at, l.captured_at,
            l.lead_type_id, lt.name AS lead_type_name,
            l.owner_user_id, owner.user_name AS assigned_to_name,
            COALESCE(l.custom_fields->>'location', l.custom_fields->>'city',
                     l.custom_fields->'address'->>'city', contact.custom_fields->>'location',
                     contact.custom_fields->>'city', contact.custom_fields->'address'->>'city') AS location,
            COALESCE(l.custom_fields->>'interest', l.custom_fields->>'product_interest',
                     l.custom_fields->>'service_interest') AS interest
       FROM leads l
       LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
       LEFT JOIN users owner ON owner.user_id = l.owner_user_id
       LEFT JOIN contacts contact ON contact.contact_id = l.contact_id
      WHERE l.lead_id=$1 AND (${visibility.clause})`,
    [id, ...visibility.params]
  );
  if (!lead.rowCount) return null;
  const [events, documents] = await Promise.all([auth.tenantPool.query(
    `SELECT * FROM (
       SELECT a.activity_id::text AS id, 'activity'::text AS event_type,
              COALESCE(a.subject,a.activity_type,'Activity') AS title, a.description,
              a.activity_at AS occurred_at, u.user_name AS actor_name, NULL::text AS status
         FROM activities a LEFT JOIN users u ON u.user_id=a.owner_user_id
        WHERE a.entity_type='lead' AND a.entity_id=$1
       UNION ALL
       SELECT t.task_id::text,'task',t.title,t.description,t.created_at,u.user_name,t.status
         FROM tasks t LEFT JOIN users u ON u.user_id=t.created_by
        WHERE t.entity_type='lead' AND t.entity_id=$1
       UNION ALL
       SELECT f.follow_up_id::text,'follow_up','Follow-up',f.notes,f.scheduled_at,u.user_name,f.status
         FROM follow_ups f LEFT JOIN users u ON u.user_id=f.owner_user_id
        WHERE f.entity_type='lead' AND f.entity_id=$1
       UNION ALL
       SELECT n.note_id::text,'note','Note',n.body,n.created_at,u.user_name,NULL::text
         FROM notes n LEFT JOIN users u ON u.user_id=n.created_by
        WHERE n.entity_type='lead' AND n.entity_id=$1
       UNION ALL
       SELECT c.call_id::text,'call',COALESCE(c.outcome,'Call'),c.notes,COALESCE(c.started_at,c.created_at),u.user_name,c.direction
         FROM calls c LEFT JOIN users u ON u.user_id=c.user_id
        WHERE c.lead_id=$1 OR (c.entity_type='lead' AND c.entity_id=$1)
       UNION ALL
       SELECT m.meeting_record_id::text,'meeting',m.topic,m.join_url,m.start_time,u.user_name,
              CASE WHEN m.is_active THEN 'active' ELSE 'inactive' END
         FROM meeting_records m LEFT JOIN users u ON u.user_id=m.assigned_to
        WHERE m.lead_id=$1
       UNION ALL
       SELECT e.email_id::text,'email',COALESCE(e.subject,'Email'),e.body,COALESCE(e.sent_at,e.created_at),u.user_name,e.direction
         FROM emails e LEFT JOIN users u ON u.user_id=e.user_id
        WHERE e.lead_id=$1
       UNION ALL
       SELECT msg.message_id::text,'message',COALESCE(msg.channel,'Message'),msg.body,msg.sent_at,u.user_name,msg.direction
         FROM messages msg LEFT JOIN users u ON u.user_id=msg.user_id
        WHERE msg.lead_id=$1
     ) timeline
     ORDER BY occurred_at DESC NULLS LAST LIMIT 1000`, [id]
  ), auth.tenantPool.query(
    `SELECT d.document_id::text AS id, d.original_name, d.mime_type,
            d.size_bytes, d.created_at AS occurred_at, u.user_name AS actor_name
       FROM documents d
       LEFT JOIN users u ON u.user_id = d.uploaded_by
      WHERE d.entity_type = 'lead' AND d.entity_id = $1
      ORDER BY d.created_at DESC`, [id]
  )]);
  const documentEvents = documents.rows.map((document) => ({
    id: document.id,
    event_type: 'document',
    title: document.original_name,
    description: document.mime_type || 'Lead document',
    occurred_at: document.occurred_at,
    actor_name: document.actor_name,
    status: null,
    size_bytes: document.size_bytes,
  }));
  return { lead: lead.rows[0], events: [...events.rows, ...documentEvents].sort((a, b) => new Date(b.occurred_at || 0) - new Date(a.occurred_at || 0)) };
}

module.exports = {
  createLead,
  updateLead,
  deleteLead,
  getLeadTimeline
};

