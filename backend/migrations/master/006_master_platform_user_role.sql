<<<<<<< Updated upstream
ALTER TABLE public.platform_users
ADD COLUMN IF NOT EXISTS role varchar(50);
=======
﻿ALTER TABLE public.platform_users
ADD COLUMN IF NOT EXISTS role VARCHAR(50);
>>>>>>> Stashed changes

UPDATE public.platform_users
SET role = 'super_admin'
WHERE role IS NULL;

ALTER TABLE public.platform_users
ALTER COLUMN role SET NOT NULL;