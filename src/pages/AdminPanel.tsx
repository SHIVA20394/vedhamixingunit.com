import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Upload, Camera, X, ArrowLeft, Heart, Trash2, Lock, Pencil, Check, Terminal } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import FolderManager from '@/components/admin/FolderManager';
import { compressImage } from '@/lib/imageCompression';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const ADMIN_PIN = '4789';
const SETTINGS_DEFAULTS = {
  download_limit: '2',
  upload_image_quality: '40',
  download_image_quality: '70',
  face_recognition_enabled: 'true',
};
const suffixKey = (k: string, panel: number) => `${k}_p${panel}`;

interface Photo {
  id: string;
  image_url: string;
  created_at: string;
}

interface AdminPanelProps { forcePanel?: number }

const AdminPanel = ({ forcePanel }: AdminPanelProps = {}) => {
  const effectivePanel = forcePanel ?? 1;
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [coupleNames, setCoupleNames] = useState('');
  const [editingNames, setEditingNames] = useState(false);
  const [namesInput, setNamesInput] = useState('');
  const [settings, setSettings] = useState(SETTINGS_DEFAULTS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const addLog = useCallback((msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, `[${time}] ${msg}`]);
  }, []);

  const fmtSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  };

  const getImageDims = (file: Blob): Promise<{ w: number; h: number }> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
      img.onerror = () => { resolve({ w: 0, h: 0 }); URL.revokeObjectURL(url); };
      img.src = url;
    });

  const handlePinSubmit = () => {
    if (pin === ADMIN_PIN) {
      setAuthenticated(true);
      setPinError(false);
    } else {
      setPinError(true);
      setPin('');
    }
  };

  const fetchPhotos = useCallback(async () => {
    let q = supabase
      .from('photos')
      .select('id, image_url, created_at')
      .order('created_at', { ascending: false });
    if (effectivePanel != null) q = q.eq('panel', effectivePanel);
    const { data } = await q;
    if (data) setPhotos(data);
  }, [effectivePanel]);

  const fetchCoupleNames = useCallback(async () => {
    const { data } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'couple_names')
      .single();
    if (data) {
      setCoupleNames(data.value);
      setNamesInput(data.value);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    const keys = Object.keys(SETTINGS_DEFAULTS).map((k) => suffixKey(k, effectivePanel));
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
  }, [effectivePanel]);

  const saveSetting = async (key: keyof typeof SETTINGS_DEFAULTS, value: string) => {
    const fullKey = suffixKey(key, effectivePanel);
    const { data: existing } = await supabase
      .from('site_settings')
      .select('id')
      .eq('key', fullKey)
      .maybeSingle();

    if (existing) {
      return supabase.from('site_settings').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id);
    }
    return supabase.from('site_settings').insert({ key: fullKey, value });
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    const safeSettings = {
      ...settings,
      download_limit: String(Math.max(0, Number(settings.download_limit) || 0)),
    };
    const results = await Promise.all(
      Object.entries(safeSettings).map(([key, value]) => saveSetting(key as keyof typeof SETTINGS_DEFAULTS, value))
    );
    const failed = results.find((result) => result.error);
    setSavingSettings(false);
    if (failed?.error) {
      toast({ title: 'Settings save failed', description: failed.error.message, variant: 'destructive' });
      return;
    }
    setSettings(safeSettings);
    toast({ title: 'Settings saved!' });
  };

  const saveCoupleNames = async () => {
    const { error } = await supabase
      .from('site_settings')
      .update({ value: namesInput, updated_at: new Date().toISOString() })
      .eq('key', 'couple_names');
    if (!error) {
      setCoupleNames(namesInput);
      setEditingNames(false);
      toast({ title: 'Couple names updated!' });
    }
  };

  useEffect(() => {
    if (authenticated) {
      fetchPhotos();
      fetchCoupleNames();
      fetchSettings();
    }
  }, [authenticated, fetchPhotos, fetchCoupleNames, fetchSettings]);

  const handleFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newPreviews = Array.from(files)
      .filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
      .map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews((prev) => [...prev, ...newPreviews]);
  }, []);

  const removePreview = (index: number) => {
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[index].url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const uploadOneDual = async (file: File) => {
    const isVideo = file.type.startsWith('video/');
    const fileId = crypto.randomUUID();
    const ext = file.name.split('.').pop() || 'jpg';
    const panel = effectivePanel;

    addLog(`▶ ${file.name} — original ${fmtSize(file.size)} (${file.type || 'unknown'}) → panel ${panel}`);

    if (isVideo) {
      const fileName = `${fileId}.${ext}`;
      addLog(`  ↑ uploading video ${fmtSize(file.size)}...`);
      const { error } = await supabase.storage.from('photos').upload(fileName, file, { contentType: file.type });
      if (error) { addLog(`  ✖ video upload failed: ${error.message}`); throw error; }
      const { data: pub } = supabase.storage.from('photos').getPublicUrl(fileName);
      await supabase.from('photos').insert({ uploader_name: 'Admin', image_url: pub.publicUrl, raw_image_url: pub.publicUrl, panel });
      addLog(`  ✓ video done`);
      return;
    }

    const origDims = await getImageDims(file);
    addLog(`  • dims: ${origDims.w}×${origDims.h}px`);

    // 1) Preview
    const preview = await compressImage(file, 800, 800, 0.5).catch(() => file);
    const pDims = await getImageDims(preview);
    addLog(`  • preview: ${pDims.w}×${pDims.h}px, ${fmtSize(preview.size)} (saved ${(100 - (preview.size / file.size) * 100).toFixed(0)}%)`);
    const previewName = `${fileId}_preview.jpg`;
    addLog(`  ↑ uploading preview...`);
    const t1 = performance.now();
    const { error: pErr } = await supabase.storage.from('photos').upload(previewName, preview, { contentType: 'image/jpeg' });
    if (pErr) { addLog(`  ✖ preview failed: ${pErr.message}`); throw pErr; }
    addLog(`  ✓ preview uploaded in ${((performance.now() - t1) / 1000).toFixed(2)}s`);
    const { data: previewPub } = supabase.storage.from('photos').getPublicUrl(previewName);

    const { data: inserted, error: dbErr } = await supabase
      .from('photos')
      .insert({ uploader_name: 'Admin', image_url: previewPub.publicUrl, panel })
      .select('id')
      .single();
    if (dbErr) throw dbErr;

    // 2) Background original
    (async () => {
      try {
        const q = Number(settings.upload_image_quality) / 100;
        const original = await compressImage(file, 4000, 4000, q).catch(() => file);
        const oDims = await getImageDims(original);
        addLog(`  • original (q=${q}): ${oDims.w}×${oDims.h}px, ${fmtSize(original.size)}`);
        const origName = `${fileId}_original.${ext}`;
        addLog(`  ↑ bg uploading original ${file.name}...`);
        const t2 = performance.now();
        const { error: oErr } = await supabase.storage.from('photos').upload(origName, original, { contentType: original.type || 'image/jpeg' });
        if (oErr) throw oErr;
        const { data: origPub } = supabase.storage.from('photos').getPublicUrl(origName);
        await supabase.from('photos').update({ raw_image_url: origPub.publicUrl }).eq('id', inserted!.id);
        addLog(`  ✓ original done in ${((performance.now() - t2) / 1000).toFixed(2)}s — ${file.name}`);
      } catch (e: any) {
        addLog(`  ✖ bg original failed: ${e?.message || e}`);
        console.error('Background original upload failed', e);
      }
    })();
  };

  const handleUpload = async () => {
    if (previews.length === 0) return;
    setUploading(true);
    const total = previews.length;
    setUploadProgress({ current: 0, total });

    try {
      let done = 0;
      let cursor = 0;
      const concurrency = 4;
      const worker = async () => {
        while (cursor < previews.length) {
          const i = cursor++;
          await uploadOneDual(previews[i].file);
          done++;
          setUploadProgress({ current: done, total });
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, previews.length) }, worker));

      toast({ title: 'Previews uploaded!', description: `${total} photo(s) live. Originals uploading in background...` });
      previews.forEach((p) => URL.revokeObjectURL(p.url));
      setPreviews([]);
      fetchPhotos();
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
      setUploadProgress({ current: 0, total: 0 });
    }
  };

  const handleDeleteAll = async () => {
    setDeleting('all');
    try {
      const fileNames = photos.map((photo) => {
        const url = new URL(photo.image_url);
        const pathParts = url.pathname.split('/');
        return pathParts[pathParts.length - 1];
      });

      if (fileNames.length > 0) {
        await supabase.storage.from('photos').remove(fileNames);
      }

      const ids = photos.map((p) => p.id);
      const { error } = await supabase.from('photos').delete().in('id', ids);
      if (error) throw error;

      setPhotos([]);
      toast({ title: 'All photos deleted' });
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  };

  const handleDelete = async (photo: Photo) => {
    setDeleting(photo.id);
    try {
      const url = new URL(photo.image_url);
      const pathParts = url.pathname.split('/');
      const fileName = pathParts[pathParts.length - 1];

      await supabase.storage.from('photos').remove([fileName]);

      const { error } = await supabase.from('photos').delete().eq('id', photo.id);
      if (error) throw error;

      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      toast({ title: 'Photo deleted' });
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  };

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-card rounded-xl p-8 w-full max-w-sm text-center space-y-6"
        >
          <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-accent" />
          </div>
          <div>
            <h2 className="font-display text-2xl text-foreground mb-1">Admin Access</h2>
            <p className="text-muted-foreground text-sm font-body">Enter 4-digit PIN to continue</p>
          </div>
          <div className="space-y-3">
            <Input
              type="password"
              maxLength={4}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="• • • •"
              value={pin}
              onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setPinError(false); }}
              onKeyDown={(e) => e.key === 'Enter' && handlePinSubmit()}
              className={`text-center text-2xl tracking-[0.5em] font-mono ${pinError ? 'border-destructive' : ''}`}
            />
            {pinError && <p className="text-destructive text-sm font-body">Incorrect PIN</p>}
            <Button onClick={handlePinSubmit} disabled={pin.length !== 4} className="w-full">
              Unlock
            </Button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/50 bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container max-w-4xl py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <a href="/" className="text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </a>
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-accent" />
              <h1 className="font-display text-xl text-foreground">Admin{effectivePanel ? ` ${effectivePanel}` : ''} — Upload Photos & Videos</h1>
            </div>
          </div>
        </div>
      </header>

      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="container max-w-4xl py-12 text-center"
      >
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="font-display text-4xl sm:text-5xl text-foreground mb-3"
        >
          Upload <span className="text-accent italic">Photos & Videos</span>
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-muted-foreground font-body text-lg max-w-md mx-auto"
        >
          Add images and videos for guests to view in the gallery
        </motion.p>
      </motion.section>

      {/* Couple Names Editor */}
      <div className="container max-w-2xl pb-6">
        <div className="glass-card rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg text-foreground">Couple Names</h3>
            {!editingNames ? (
              <Button variant="ghost" size="sm" onClick={() => setEditingNames(true)}>
                <Pencil className="w-4 h-4 mr-1" /> Edit
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={saveCoupleNames}>
                <Check className="w-4 h-4 mr-1" /> Save
              </Button>
            )}
          </div>
          {editingNames ? (
            <Input
              value={namesInput}
              onChange={(e) => setNamesInput(e.target.value)}
              placeholder="e.g. Priya & Rahul"
              className="font-display text-xl text-center"
              onKeyDown={(e) => e.key === 'Enter' && saveCoupleNames()}
            />
          ) : (
            <p className="font-display text-2xl text-accent italic text-center">{coupleNames}</p>
          )}
        </div>
      </div>

      <div className="container max-w-2xl pb-6 space-y-3">
        <a href={`/admin/settings?panel=${effectivePanel}`}>
          <Button variant="outline" className="w-full">
            <Lock className="w-4 h-4 mr-2" /> Open Admin Settings (Panel {effectivePanel})
          </Button>
        </a>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setShowLogs((v) => !v)}>
            <Terminal className="w-4 h-4 mr-2" />
            {showLogs ? 'Hide' : 'View'} Upload Logs {logs.length > 0 && `(${logs.length})`}
          </Button>
          {logs.length > 0 && (
            <Button variant="ghost" onClick={() => setLogs([])}>Clear</Button>
          )}
        </div>
        {showLogs && (
          <div className="bg-black text-green-400 font-mono text-xs rounded-lg p-4 max-h-80 overflow-auto border border-border">
            {logs.length === 0 ? (
              <div className="text-muted-foreground">No upload activity yet. Upload a file to see size & progress logs here.</div>
            ) : (
              logs.map((line, i) => (
                <div key={i} className="whitespace-pre-wrap leading-relaxed">{line}</div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="container max-w-2xl pb-16 space-y-6">
        <div
          className={`relative border-2 border-dashed rounded-lg p-12 text-center transition-all duration-300 cursor-pointer ${
            dragOver
              ? 'border-accent bg-accent/10 scale-[1.02]'
              : 'border-border hover:border-primary/50 hover:bg-card/50'
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
          onClick={() => fileRef.current?.click()}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <motion.div animate={{ y: dragOver ? -5 : 0 }} className="flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
              {dragOver ? <Camera className="w-7 h-7 text-accent" /> : <Upload className="w-7 h-7 text-muted-foreground" />}
            </div>
            <p className="font-display text-xl text-foreground">
              {dragOver ? 'Drop your files here' : 'Select photos or videos to upload'}
            </p>
            <p className="text-sm text-muted-foreground">Drag & drop or tap to select images and videos</p>
          </motion.div>
        </div>

        <AnimatePresence>
          {previews.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-4"
            >
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {previews.map((p, i) => (
                  <motion.div
                    key={p.url}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className="relative aspect-square rounded-lg overflow-hidden group"
                  >
                    {p.file.type.startsWith('video/') ? (
                      <video src={p.url} className="w-full h-full object-cover" muted />
                    ) : (
                      <img src={p.url} alt="" className="w-full h-full object-cover" />
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); removePreview(i); }}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-foreground/70 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5 text-background" />
                    </button>
                  </motion.div>
                ))}
              </div>

              <Button
                onClick={handleUpload}
                disabled={uploading}
                className="w-full gold-gradient text-primary-foreground font-display text-lg py-6 hover:opacity-90 transition-opacity border-0"
              >
                <Heart className="w-5 h-5 mr-2" />
                {uploading ? `Uploading ${uploadProgress.current}/${uploadProgress.total}...` : `Upload ${previews.length} Photo${previews.length > 1 ? 's' : ''}`}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Folder Manager */}
        <FolderManager uploadQuality={Number(settings.upload_image_quality)} activePanel={effectivePanel} />

        {photos.length > 0 && (
          <div className="space-y-4 pt-8">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl text-foreground">Uploaded Photos</h3>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground font-body">{photos.length} photo{photos.length !== 1 ? 's' : ''}</span>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" disabled={deleting === 'all'}>
                      <Trash2 className="w-4 h-4 mr-1" /> Delete All
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete all photos?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will permanently remove all {photos.length} photo{photos.length !== 1 ? 's' : ''} from the gallery. This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDeleteAll}>
                        Delete All
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              <AnimatePresence>
                {photos.map((photo) => (
                  <motion.div
                    key={photo.id}
                    layout
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className="relative aspect-square rounded-lg overflow-hidden group"
                  >
                    {photo.image_url.match(/\.(mp4|webm|mov|avi|mkv)(\?|$)/i) ? (
                      <video src={photo.image_url} className="w-full h-full object-cover" muted />
                    ) : (
                      <img src={photo.image_url} alt="" className="w-full h-full object-cover" />
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button
                          className="absolute top-1 right-1 w-7 h-7 rounded-full bg-destructive/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          disabled={deleting === photo.id}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-destructive-foreground" />
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete photo?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently remove the photo from the gallery.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(photo)}>
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPanel;
