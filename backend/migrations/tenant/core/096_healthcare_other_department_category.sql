BEGIN;

INSERT INTO healthcare_department_categories(category_code,category_name,description)
VALUES ('OTHER','Other','Other hospital department or specialty not listed above.')
ON CONFLICT (category_code) DO NOTHING;

COMMIT;
