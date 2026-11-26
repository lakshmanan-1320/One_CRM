/**
 * Shared writer for specialty patient history. Specialty create/update handlers
 * should call this after saving their source record. sourceType + sourceId make
 * the event idempotent when the source record is edited.
 */
async function upsertPatientTimelineEvent(pool, event) {
  const values = [
    event.patientId, event.specialtyKey, event.moduleCode, event.menuKey,
    event.submenuKey, event.eventType, event.title, event.summary || null,
    event.status || null, event.occurredAt || new Date(), event.sourceType,
    String(event.sourceId), JSON.stringify(event.metadata || {}),
  ];
  const result = await pool.query(
    `INSERT INTO healthcare_patient_timeline_events
       (patient_id,specialty_key,module_code,menu_key,submenu_key,event_type,title,summary,status,occurred_at,source_type,source_id,metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
     ON CONFLICT (source_type,source_id) DO UPDATE SET
       patient_id=EXCLUDED.patient_id,specialty_key=EXCLUDED.specialty_key,
       module_code=EXCLUDED.module_code,menu_key=EXCLUDED.menu_key,
       submenu_key=EXCLUDED.submenu_key,event_type=EXCLUDED.event_type,
       title=EXCLUDED.title,summary=EXCLUDED.summary,status=EXCLUDED.status,
       occurred_at=EXCLUDED.occurred_at,metadata=EXCLUDED.metadata,updated_at=NOW()
     RETURNING event_id`, values
  );
  return result.rows[0];
}

module.exports = { upsertPatientTimelineEvent };
