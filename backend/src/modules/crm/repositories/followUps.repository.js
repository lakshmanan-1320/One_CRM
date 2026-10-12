const selectFollowUps = `
  SELECT f.*, f.follow_up_id AS id, l.name AS lead_name, lt.name AS linked_to,
         u.user_name AS assigned_to_name
  FROM follow_ups f
  LEFT JOIN leads l ON f.entity_type = 'lead' AND l.lead_id = f.entity_id
  LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
  LEFT JOIN users u ON u.user_id = f.owner_user_id`;

async function listFollowUps(auth, visibility) {
  return auth.tenantPool.query(`${selectFollowUps} WHERE (${visibility.clause}) ORDER BY f.scheduled_at DESC LIMIT 500`, visibility.params);
}

async function createFollowUp(auth, data) {
  return auth.tenantPool.query(
    `INSERT INTO follow_ups(owner_user_id, entity_type, entity_id, scheduled_at, status, channel, priority)
     VALUES($1, 'lead', $2, $3, $4, $5, $6) RETURNING *, follow_up_id AS id`,
    [data.assignedTo, data.leadId, data.scheduledAt, data.status, data.channel, data.priority]
  );
}

async function updateFollowUp(auth, id, data, visibility) {
  return auth.tenantPool.query(
    `UPDATE follow_ups SET owner_user_id=$2, entity_id=$3, scheduled_at=$4, status=$5, channel=$6, priority=$7
     WHERE follow_up_id=$1 AND (${visibility.clause}) RETURNING *, follow_up_id AS id`,
    [id, data.assignedTo, data.leadId, data.scheduledAt, data.status, data.channel, data.priority, ...visibility.params]
  );
}

async function deleteFollowUp(auth, id, visibility) {
  return auth.tenantPool.query(`DELETE FROM follow_ups WHERE follow_up_id=$1 AND (${visibility.clause}) RETURNING follow_up_id AS id`, [id, ...visibility.params]);
}

async function setFollowUpActive(auth, id, isActive, visibility) {
  return auth.tenantPool.query(
    `UPDATE follow_ups SET is_active=$2 WHERE follow_up_id=$1 AND (${visibility.clause})
     RETURNING *, follow_up_id AS id`,
    [id, isActive, ...visibility.params]
  );
}

module.exports = { listFollowUps, createFollowUp, updateFollowUp, deleteFollowUp, setFollowUpActive };
