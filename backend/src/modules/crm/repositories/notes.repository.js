const ensuredNotePools = new WeakMap();

async function ensureNotesSchema(auth) {
  const pool = auth.tenantPool;
  if (!ensuredNotePools.has(pool)) {
    const setup = (async () => {
      await pool.query('ALTER TABLE notes ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE');
      await pool.query('ALTER TABLE notes ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL');
      await pool.query('UPDATE notes SET owner_user_id = created_by WHERE owner_user_id IS NULL AND created_by IS NOT NULL');
      await pool.query('CREATE INDEX IF NOT EXISTS idx_notes_owner ON notes(owner_user_id)');
    })();
    ensuredNotePools.set(pool, setup);
    setup.catch(() => ensuredNotePools.delete(pool));
  }
  await ensuredNotePools.get(pool);
}

async function listNotes(auth, visibility) {
  await ensureNotesSchema(auth);
  return auth.tenantPool.query(
    `SELECT n.note_id AS id, n.body, n.entity_type, n.entity_id, n.created_by AS author_id,
            n.created_at, n.is_active, author.user_name AS author_name,
            COALESCE(lead.name, contact.name) AS linked_record_name,
            CASE WHEN n.entity_type = 'lead' THEN lead_type.name ELSE contact_lead_type.name END AS linked_to_name,
            CASE WHEN n.entity_type = 'lead' THEN 'Lead' ELSE 'Contact' END AS linked_record_type
     FROM notes n
     LEFT JOIN users author ON author.user_id = n.created_by
     LEFT JOIN leads lead ON n.entity_type = 'lead' AND lead.lead_id = n.entity_id
     LEFT JOIN lead_types lead_type ON lead_type.lead_type_id = lead.lead_type_id
     LEFT JOIN contacts contact ON n.entity_type = 'contact' AND contact.contact_id = n.entity_id
     LEFT JOIN LATERAL (
       SELECT lt.name FROM leads related_lead JOIN lead_types lt ON lt.lead_type_id = related_lead.lead_type_id
       WHERE related_lead.contact_id = contact.contact_id
       ORDER BY related_lead.updated_at DESC NULLS LAST, related_lead.created_at DESC LIMIT 1
     ) contact_lead_type ON n.entity_type = 'contact'
     WHERE (${visibility.clause})
     ORDER BY n.created_at DESC LIMIT 1000`, visibility.params
  );
}

async function listNoteAuthors(auth) {
  return auth.tenantPool.query(
    `SELECT u.user_id AS id, u.user_name AS name
     FROM users u JOIN roles r ON r.role_id = u.role_id
     WHERE LOWER(r.role_code) NOT IN ('admin', 'client_admin') AND NOT r.is_client_admin
       AND LOWER(u.user_name) <> 'admin'
     ORDER BY u.user_name`
  );
}

async function createNote(auth, data) {
  await ensureNotesSchema(auth);
  return auth.tenantPool.query(
    `INSERT INTO notes (created_by, owner_user_id, entity_type, entity_id, body)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING note_id AS id, created_by AS author_id, entity_type, entity_id, body, created_at, is_active`,
    [data.authorId, auth.userId, data.entityType, data.entityId, data.body]
  );
}

async function updateNote(auth, noteId, data, visibility) {
  await ensureNotesSchema(auth);
  return auth.tenantPool.query(
    `UPDATE notes AS note SET created_by=$2, entity_type=$3, entity_id=$4, body=$5
     WHERE note.note_id=$1 AND (${visibility.clause})
     RETURNING note_id AS id, created_by AS author_id, entity_type, entity_id, body, created_at, is_active`,
    [noteId, data.authorId, data.entityType, data.entityId, data.body, ...visibility.params]
  );
}

async function setNoteActive(auth, noteId, isActive, visibility) {
  await ensureNotesSchema(auth);
  return auth.tenantPool.query(
    `UPDATE notes AS note SET is_active=$2 WHERE note.note_id=$1 AND (${visibility.clause})
     RETURNING note_id AS id, is_active`, [noteId, isActive, ...visibility.params]
  );
}

async function noteEntityExists(auth, entityType, entityId, visibility) {
  const table = entityType === 'lead' ? 'leads' : 'contacts';
  const idColumn = entityType === 'lead' ? 'lead_id' : 'contact_id';
  return auth.tenantPool.query(
    `SELECT 1 FROM ${table} ${entityType} WHERE ${entityType}.${idColumn}=$1 AND (${visibility.clause}) LIMIT 1`,
    [entityId, ...visibility.params]
  );
}

async function noteAuthorExists(auth, authorId) {
  return auth.tenantPool.query(
    `SELECT 1 FROM users u JOIN roles r ON r.role_id=u.role_id
     WHERE u.user_id=$1 AND LOWER(r.role_code) NOT IN ('admin', 'client_admin') AND NOT r.is_client_admin AND LOWER(u.user_name) <> 'admin'`,
    [authorId]
  );
}

module.exports = { listNotes, listNoteAuthors, createNote, updateNote, setNoteActive, noteEntityExists, noteAuthorExists };
