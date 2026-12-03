BEGIN;

UPDATE healthcare_ophthalmology_records
   SET status = CASE status
     WHEN 'planned' THEN 'advised'
     WHEN 'scheduled' THEN 'booked'
     WHEN 'in_progress' THEN 'booked'
     ELSE status
   END,
       updated_at = NOW()
 WHERE feature_code = 'hc_ophthalmology_surgery_planning'
   AND status IN ('planned', 'scheduled', 'in_progress');

COMMIT;
