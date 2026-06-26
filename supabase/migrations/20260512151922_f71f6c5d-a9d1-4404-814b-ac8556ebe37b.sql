ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS panel SMALLINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_photos_panel ON public.photos(panel);