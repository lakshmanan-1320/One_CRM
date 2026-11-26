BEGIN;

INSERT INTO healthcare_patient_timeline_events
  (patient_id,specialty_key,module_code,submenu_key,event_type,title,summary,status,occurred_at,source_type,source_id,metadata)
SELECT record.patient_id,'ophthalmology',record.feature_code,feature.submenu_key,
       'clinical_record',record.title,feature.label,
       CASE WHEN record.is_active THEN record.status ELSE 'inactive' END,
       record.record_date::timestamptz,'healthcare_ophthalmology_record',record.record_id::text,
       jsonb_build_object('doctorId',record.doctor_id,'details',record.details)
  FROM healthcare_ophthalmology_records record
  JOIN (VALUES
    ('hc_ophthalmology_vision_tests','ophthalmology-vision-refraction-tests','Vision & Refraction Tests'),
    ('hc_ophthalmology_eye_examination','ophthalmology-eye-examination','Eye Examination'),
    ('hc_ophthalmology_diagnostics_imaging','ophthalmology-diagnostics-imaging','Diagnostics & Imaging'),
    ('hc_ophthalmology_treatment_plan','ophthalmology-treatment-plan','Diagnosis & Treatment Plan'),
    ('hc_ophthalmology_surgery_planning','ophthalmology-surgery-planning','Surgery & Procedure Planning'),
    ('hc_ophthalmology_optical_prescription','ophthalmology-optical-prescription','Optical & Prescription')
  ) AS feature(module_code,submenu_key,label) ON feature.module_code=record.feature_code
 WHERE record.status <> 'archived'
ON CONFLICT (source_type,source_id) DO NOTHING;

COMMIT;
