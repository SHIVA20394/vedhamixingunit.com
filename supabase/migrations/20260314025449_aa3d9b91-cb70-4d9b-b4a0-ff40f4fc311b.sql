
CREATE TABLE public.site_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view settings" ON public.site_settings FOR SELECT TO public USING (true);
CREATE POLICY "Anyone can update settings" ON public.site_settings FOR UPDATE TO public USING (true) WITH CHECK (true);
CREATE POLICY "Anyone can insert settings" ON public.site_settings FOR INSERT TO public WITH CHECK (true);

INSERT INTO public.site_settings (key, value) VALUES ('couple_names', 'Bride & Groom');
