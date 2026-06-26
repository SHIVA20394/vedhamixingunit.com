import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Images, Download, ScanFace, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import logo from '@/assets/logo.png';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import FaceCapture from '@/components/FaceCapture';
import { compressImage } from '@/lib/imageCompression';

const STORAGE_KEY = 'vedha_download_count';
const SETTINGS_DEFAULTS = {
  download_limit: '2',
  download_image_quality: '70',
  face_recognition_enabled: 'true',
};

interface Photo {
  id: string;
  uploader_name: string;
  message: string | null;
  image_url: string;
  raw_image_url: string | null;
  created_at: string;
}

interface UserPanelProps { panelNumber?: number }

const UserPanel = ({ panelNumber = 1 }: UserPanelProps) => {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [coupleNames, setCoupleNames] = useState('');
  const [downloadCount, setDownloadCount] = useState(() => {
    return parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10);
  });
  const [settings, setSettings] = useState(SETTINGS_DEFAULTS);

  // Face recognition state
  const [showFaceCapture, setShowFaceCapture] = useState(true);
  const [isMatching, setIsMatching] = useState(false);
  const [matchedIds, setMatchedIds] = useState<string[] | null>(null);
  const [showAllPhotos, setShowAllPhotos] = useState(false);

  const displayedPhotos = matchedIds && !showAllPhotos
    ? photos.filter((p) => matchedIds.includes(p.id))
    : photos;
  const downloadLimit = Math.max(0, Number(settings.download_limit) || 0);
  const faceRecognitionEnabled = settings.face_recognition_enabled === 'true';

  const handleDownload = useCallback(async (photo: Photo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloadCount >= downloadLimit) {
      toast.error(`Download limit reached (${downloadLimit}/${downloadLimit})`);
      return;
    }
    try {
      const url = photo.raw_image_url || photo.image_url;
      const ext = url.match(/\.(jpg|jpeg|png|webp|mp4|webm|mov|avi|mkv)/i)?.[1] || 'jpg';
      const isVideo = /^(mp4|webm|mov|avi|mkv)$/i.test(ext);
      const fileName = `vedha_${photo.id.slice(0, 8)}.${isVideo ? ext : 'jpg'}`;
      try {
        const res = await fetch(url, { mode: 'cors' });
        let blob = await res.blob();
        if (!isVideo) {
          const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
          const compressed = await compressImage(file, 1600, 1600, Number(settings.download_image_quality) / 100).catch(() => file);
          blob = compressed;
        }
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      } catch {
        window.open(url, '_blank');
      }
      const newCount = downloadCount + 1;
      setDownloadCount(newCount);
      localStorage.setItem(STORAGE_KEY, String(newCount));
      toast.success(`Downloaded (${newCount}/${downloadLimit})`);
    } catch {
      toast.error('Download failed');
    }
  }, [downloadCount, downloadLimit, settings.download_image_quality]);

  const handleFaceCapture = async (base64: string) => {
    setIsMatching(true);
    try {
      const photoUrls = photos
        .filter((p) => !p.image_url.match(/\.(mp4|webm|mov|avi|mkv)(\?|$)/i))
        .map((p) => ({ id: p.id, url: p.image_url }));

      if (photoUrls.length === 0) {
        toast.error('No photos to match against');
        setShowFaceCapture(false);
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/face-match`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            selfie_base64: base64,
            photo_urls: photoUrls,
          }),
        }
      );

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Face matching failed');
      }

      const data = await response.json();
      const ids: string[] = data.matching_ids || [];
      setMatchedIds(ids);
      setShowFaceCapture(false);

      if (ids.length > 0) {
        toast.success(`Found ${ids.length} photo${ids.length > 1 ? 's' : ''} of you!`);
      } else {
        toast.info('No matching photos found. Showing all photos.');
        setShowAllPhotos(true);
      }
    } catch (err: any) {
      console.error('Face match error:', err);
      toast.error(err.message || 'Face recognition failed');
      setShowFaceCapture(false);
    } finally {
      setIsMatching(false);
    }
  };

  const fetchCoupleNames = async () => {
    const { data } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'couple_names')
      .single();
    if (data) setCoupleNames(data.value);
  };

  const fetchSettings = async () => {
    const keys = Object.keys(SETTINGS_DEFAULTS).map((k) => `${k}_p${panelNumber}`);
    const { data } = await supabase
      .from('site_settings')
      .select('key, value')
      .in('key', keys);
    const next = { ...SETTINGS_DEFAULTS };
    data?.forEach((item) => {
      const base = item.key.replace(/_p\d+$/, '');
      if (base in next) next[base as keyof typeof SETTINGS_DEFAULTS] = item.value;
    });
    setSettings(next);
  };

  const fetchPhotos = async () => {
    const { data } = await supabase
      .from('photos')
      .select('*')
      .eq('panel', panelNumber)
      .order('created_at', { ascending: false });
    setPhotos(data || []);
    setLoading(false);
  };

  useEffect(() => {
    fetchPhotos();
    fetchCoupleNames();
    fetchSettings();

    const channel = supabase
      .channel('photos-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'photos' }, () => {
        fetchPhotos();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border/50 bg-card/50 backdrop-blur-sm">
        <div className="container max-w-5xl py-3 flex items-center gap-3">
          <img src={logo} alt="Vedha Mixing Unit" className="w-10 h-10 object-contain" />
          <h1 className="font-display text-xl font-bold text-foreground tracking-wide">Vedha Mixing Unit</h1>
        </div>
      </header>

      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="container max-w-5xl py-12 text-center"
      >
        {coupleNames && (
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="font-display text-3xl sm:text-4xl text-accent italic mb-2"
          >
            {coupleNames}
          </motion.h2>
        )}
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="font-display text-4xl sm:text-5xl text-foreground mb-3"
        >
          Photo <span className="text-accent italic">Gallery</span>
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-muted-foreground font-body text-lg max-w-md mx-auto"
        >
          Browse through all the beautiful moments captured
        </motion.p>
      </motion.section>

      {/* Face Capture Section */}
      {!loading && photos.length > 0 && faceRecognitionEnabled && showFaceCapture && (
        <div className="container max-w-5xl pb-6">
          <div className="glass-card rounded-xl p-6">
            <FaceCapture
              onCapture={handleFaceCapture}
              onSkip={() => setShowFaceCapture(false)}
              isMatching={isMatching}
            />
          </div>
        </div>
      )}

      {/* Filter bar when face matched */}
      {faceRecognitionEnabled && matchedIds && !showFaceCapture && (
        <div className="container max-w-5xl pb-4">
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between bg-accent/10 rounded-lg px-4 py-3"
          >
            <div className="flex items-center gap-2">
              <ScanFace className="w-4 h-4 text-accent" />
              <span className="text-sm text-foreground font-medium">
                {showAllPhotos
                  ? 'Showing all photos'
                  : `Showing ${matchedIds.length} matched photo${matchedIds.length !== 1 ? 's' : ''}`}
              </span>
            </div>
            <div className="flex gap-2">
              {!showAllPhotos && matchedIds.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setShowAllPhotos(true)}>
                  Show All
                </Button>
              )}
              {showAllPhotos && matchedIds.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setShowAllPhotos(false)}>
                  Show My Photos
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setMatchedIds(null); setShowAllPhotos(false); setShowFaceCapture(true); }}
              >
                <ScanFace className="w-3 h-3 mr-1" />
                Rescan
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      <div className="container max-w-5xl pb-16">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-square rounded-lg bg-muted animate-pulse" />
            ))}
          </div>
        ) : displayedPhotos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mb-4">
              <Images className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="font-display text-2xl text-foreground mb-2">No photos yet</h3>
            <p className="text-muted-foreground font-body">Photos will appear here once uploaded</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedPhotos.map((photo, i) => (
              <motion.div
                key={photo.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, duration: 0.4 }}
                className="group relative overflow-hidden rounded-lg glass-card cursor-pointer"
                onClick={() => setSelectedPhoto(photo)}
              >
                <div className="aspect-[4/3] overflow-hidden">
                  {photo.image_url.match(/\.(mp4|webm|mov|avi|mkv)(\?|$)/i) ? (
                    <video
                      src={photo.image_url}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                      muted loop playsInline
                      onMouseOver={(e) => (e.target as HTMLVideoElement).play()}
                      onMouseOut={(e) => (e.target as HTMLVideoElement).pause()}
                    />
                  ) : (
                    <img
                      src={photo.image_url}
                      alt="Photo"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                      loading="lazy"
                    />
                  )}
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-foreground/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                {matchedIds?.includes(photo.id) && (
                  <div className="absolute top-2 left-2 bg-accent text-accent-foreground text-xs px-2 py-0.5 rounded-full font-medium">
                    You
                  </div>
                )}
                <button
                  onClick={(e) => handleDownload(photo, e)}
                  disabled={downloadCount >= downloadLimit}
                  className="absolute top-2 right-2 p-2 rounded-full bg-background/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={downloadCount >= downloadLimit ? 'Download limit reached' : 'Download'}
                >
                  <Download className="w-4 h-4 text-foreground" />
                </button>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-foreground/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedPhoto(null)}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="glass-card rounded-xl overflow-hidden max-w-3xl w-full max-h-[90vh]"
              onClick={(e) => e.stopPropagation()}
            >
              {selectedPhoto.image_url.match(/\.(mp4|webm|mov|avi|mkv)(\?|$)/i) ? (
                <video src={selectedPhoto.raw_image_url || selectedPhoto.image_url} className="w-full max-h-[75vh] object-contain bg-foreground/5" controls autoPlay muted />
              ) : (
                <img src={selectedPhoto.raw_image_url || selectedPhoto.image_url} alt="" className="w-full max-h-[75vh] object-contain bg-foreground/5" />
              )}
              <div className="p-4 flex items-center justify-between">
                <p className="text-xs text-muted-foreground font-body">
                  {new Date(selectedPhoto.created_at).toLocaleString()}
                </p>
                <button
                  onClick={(e) => handleDownload(selectedPhoto, e)}
                  disabled={downloadCount >= downloadLimit}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-foreground text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4" />
                  {downloadCount >= downloadLimit ? 'Limit reached' : `Download (${downloadCount}/${downloadLimit})`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default UserPanel;
