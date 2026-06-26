
-- Create photos table
CREATE TABLE public.photos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  uploader_name TEXT NOT NULL,
  message TEXT,
  image_url TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;

-- Anyone can view photos (public gallery)
CREATE POLICY "Anyone can view photos" ON public.photos
  FOR SELECT USING (true);

-- Anyone can insert photos (admin uploads without auth for now)
CREATE POLICY "Anyone can insert photos" ON public.photos
  FOR INSERT WITH CHECK (true);

-- Anyone can delete photos (admin panel)
CREATE POLICY "Anyone can delete photos" ON public.photos
  FOR DELETE USING (true);

-- Create storage bucket for photos
INSERT INTO storage.buckets (id, name, public)
VALUES ('photos', 'photos', true);

-- Allow public uploads to photos bucket
CREATE POLICY "Allow public uploads" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'photos');

-- Allow public reads from photos bucket
CREATE POLICY "Allow public reads" ON storage.objects
  FOR SELECT USING (bucket_id = 'photos');

-- Allow public deletes from photos bucket
CREATE POLICY "Allow public deletes" ON storage.objects
  FOR DELETE USING (bucket_id = 'photos');
