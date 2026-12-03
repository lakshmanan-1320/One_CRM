BEGIN;

ALTER TABLE calls ADD COLUMN IF NOT EXISTS patient_id UUID REFERENCES healthcare_patients(patient_id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS patient_id UUID REFERENCES healthcare_patients(patient_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_calls_patient_timeline ON calls(patient_id,COALESCE(started_at,created_at) DESC) WHERE patient_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_patient_timeline ON messages(patient_id,sent_at DESC) WHERE patient_id IS NOT NULL;

CREATE OR REPLACE FUNCTION healthcare_match_patient_phone(phone_value TEXT)
RETURNS UUID LANGUAGE plpgsql STABLE AS $$
DECLARE digits TEXT; matched_id UUID; matched_count INTEGER;
BEGIN
  digits := RIGHT(REGEXP_REPLACE(COALESCE(phone_value,''),'[^0-9]','','g'),10);
  IF LENGTH(digits) <> 10 THEN RETURN NULL; END IF;
  SELECT COUNT(*),MIN(patient_id::text)::uuid INTO matched_count,matched_id
    FROM healthcare_patients
   WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile_number,''),'[^0-9]','','g'),10)=digits
      OR RIGHT(REGEXP_REPLACE(COALESCE(alternate_number,''),'[^0-9]','','g'),10)=digits;
  IF matched_count=1 THEN RETURN matched_id; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION healthcare_link_call_patient()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE phone_value TEXT;
BEGIN
  IF NEW.patient_id IS NOT NULL THEN RETURN NEW; END IF;
  phone_value := COALESCE(NULLIF(NEW.phone_number,''),(
    SELECT COALESCE(NULLIF(contact.phone,''),NULLIF(contact.mobile,''),lead.phone,'')
      FROM leads lead LEFT JOIN contacts contact ON contact.contact_id=COALESCE(NEW.contact_id,lead.contact_id)
     WHERE lead.lead_id=NEW.lead_id LIMIT 1));
  NEW.patient_id := healthcare_match_patient_phone(phone_value);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION healthcare_link_message_patient()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE phone_value TEXT;
BEGIN
  IF NEW.patient_id IS NOT NULL THEN RETURN NEW; END IF;
  phone_value := COALESCE(NULLIF(NEW.recipient,''),NULLIF(NEW.sender,''),(
    SELECT COALESCE(NULLIF(contact.phone,''),NULLIF(contact.mobile,''),lead.phone,'')
      FROM leads lead LEFT JOIN contacts contact ON contact.contact_id=COALESCE(NEW.contact_id,lead.contact_id)
     WHERE lead.lead_id=NEW.lead_id LIMIT 1));
  NEW.patient_id := healthcare_match_patient_phone(phone_value);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_healthcare_link_call_patient ON calls;
CREATE TRIGGER trg_healthcare_link_call_patient BEFORE INSERT OR UPDATE OF phone_number,contact_id,lead_id ON calls
FOR EACH ROW EXECUTE FUNCTION healthcare_link_call_patient();

DROP TRIGGER IF EXISTS trg_healthcare_link_message_patient ON messages;
CREATE TRIGGER trg_healthcare_link_message_patient BEFORE INSERT OR UPDATE OF recipient,sender,contact_id,lead_id ON messages
FOR EACH ROW EXECUTE FUNCTION healthcare_link_message_patient();

UPDATE calls c SET patient_id=healthcare_match_patient_phone(COALESCE(NULLIF(c.phone_number,''),(
  SELECT COALESCE(NULLIF(contact.phone,''),NULLIF(contact.mobile,''),lead.phone,'')
    FROM leads lead LEFT JOIN contacts contact ON contact.contact_id=COALESCE(c.contact_id,lead.contact_id)
   WHERE lead.lead_id=c.lead_id LIMIT 1)))
 WHERE c.patient_id IS NULL;

UPDATE messages m SET patient_id=healthcare_match_patient_phone(COALESCE(NULLIF(m.recipient,''),NULLIF(m.sender,''),(
  SELECT COALESCE(NULLIF(contact.phone,''),NULLIF(contact.mobile,''),lead.phone,'')
    FROM leads lead LEFT JOIN contacts contact ON contact.contact_id=COALESCE(m.contact_id,lead.contact_id)
   WHERE lead.lead_id=m.lead_id LIMIT 1)))
 WHERE m.patient_id IS NULL;

COMMIT;
