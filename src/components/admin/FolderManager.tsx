import { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Folder, FolderPlus, FolderOpen, FolderSync, Upload, X, Trash2, RefreshCw, ChevronRight, Image, Eye, EyeOff } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { compressImage } from '@/lib/imageCompression';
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

interface FolderType {
  id: string;
  name: string;
  created_at: string;
  photo_count?: number;
}

interface Photo {
  id: string;
  image_url: string;
  created_at: string;
  folder_id: string | null;
}

interface FolderManagerProps {
  uploadQuality: number;
  activePanel?: number;
}

const FolderManager = ({ uploadQuality, activePanel = 1 }: FolderManagerProps) => {
  const [folders, setFolders] = useState<FolderType[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<FolderType | null>(null);
  const [folderPhotos, setFolderPhotos] = useState<Photo[]>([]);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [watching, setWatching] = useState(false);
  const [watchFolderName, setWatchFolderName] = useState('');
  const [watchedFileNames, setWatchedFileNames] = useState<Set<string>>(new Set());
  const [watchFolderId, setWatchFolderId] = useState<string | null>(null);
  const [watchLog, setWatchLog] = useState<string[]>([]);
  const [scanInterval, setScanInterval] = useState(5);
  const [hasDirectoryAccess, setHasDirectoryAccess] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const watchInputRef = useRef<HTMLInputElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchedFilesRef = useRef<Set<string>>(new Set());
  const dirHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const isScanning = useRef(false);

  const fetchFolders = useCallback(async () => {
    const { data: foldersData } = await supabase
      .from('folders')
      .select('*')
      .order('created_at', { ascending: false });

    if (foldersData) {
      const foldersWithCounts = await Promise.all(
        foldersData.map(async (folder) => {
          const { count } = await supabase
            .from('photos')
            .select('*', { count: 'exact', head: true })
            .eq('folder_id', folder.id);
          return { ...folder, photo_count: count || 0 };
        })
      );
      setFolders(foldersWithCounts);
    }
  }, []);

  const fetchFolderPhotos = useCallback(async (folderId: string) => {
    const { data } = await supabase
      .from('photos')
      .select('id, image_url, created_at, folder_id')
      .eq('folder_id', folderId)
      .order('created_at', { ascending: false });
    if (data) setFolderPhotos(data as Photo[]);
  }, []);

  useEffect(() => {
    fetchFolders();
  }, [fetchFolders]);

  useEffect(() => {
    if (selectedFolder && autoRefresh) {
      intervalRef.current = setInterval(() => {
        fetchFolderPhotos(selectedFolder.id);
      }, 5000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [selectedFolder, autoRefresh, fetchFolderPhotos]);

  useEffect(() => {
    if (selectedFolder) {
      fetchFolderPhotos(selectedFolder.id);
    }
  }, [selectedFolder, fetchFolderPhotos]);

  const createFolder = async () => {
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    const { error } = await supabase.from('folders').insert({ name: newFolderName.trim() });
    if (error) {
      toast({ title: 'Error creating folder', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Folder created!' });
      setNewFolderName('');
      fetchFolders();
    }
    setCreatingFolder(false);
  };

  const handleComputerFolder = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const firstFile = files[0];
    const relativePath = (firstFile as any).webkitRelativePath || firstFile.name;
    const folderName = relativePath.split('/')[0] || 'Imported Folder';

    const mediaFiles = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );

    if (mediaFiles.length === 0) {
      toast({ title: 'No media files found', description: 'The selected folder has no images or videos.', variant: 'destructive' });
      return;
    }

    const { data: newFolder, error: folderErr } = await supabase
      .from('folders')
      .insert({ name: folderName })
      .select()
      .single();

    if (folderErr || !newFolder) {
      toast({ title: 'Error creating folder', description: folderErr?.message, variant: 'destructive' });
      return;
    }

    setUploading(true);
    const total = mediaFiles.length;
    setUploadProgress({ current: 0, total });

    try {
      await uploadFilesParallel(mediaFiles, newFolder.id, 6, (done, t) => {
        setUploadProgress({ current: done, total: t });
      });

      toast({ title: 'Folder imported!', description: `${total} file(s) uploaded to "${folderName}"` });
      fetchFolders();
      setSelectedFolder({ ...newFolder, photo_count: total });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
      setUploadProgress({ current: 0, total: 0 });
    }
  };

  const uploadSingleFile = async (file: File, folderId: string) => {
    const isVideo = file.type.startsWith('video/');
    const fileId = crypto.randomUUID();
    const ext = file.name.split('.').pop() || 'jpg';

    if (isVideo) {
      const fileName = `${fileId}.${ext}`;
      const { error } = await supabase.storage.from('photos').upload(fileName, file, {
        cacheControl: '3600',
        contentType: file.type,
      });
      if (error) throw error;
      const { data: pub } = supabase.storage.from('photos').getPublicUrl(fileName);
      await supabase.from('photos').insert({
        uploader_name: 'Admin',
        image_url: pub.publicUrl,
        raw_image_url: pub.publicUrl,
        folder_id: folderId,
        panel: activePanel,
      });
      return;
    }

    // 1) Fast preview (max 800px) — uploaded first for instant display
    const preview = await compressImage(file, 800, 800, 0.5).catch(() => file);
    const previewName = `${fileId}_preview.jpg`;
    const { error: pErr } = await supabase.storage.from('photos').upload(previewName, preview, {
      cacheControl: '3600',
      contentType: 'image/jpeg',
    });
    if (pErr) throw pErr;
    const { data: previewPub } = supabase.storage.from('photos').getPublicUrl(previewName);

    const { data: inserted, error: dbErr } = await supabase.from('photos').insert({
      uploader_name: 'Admin',
      image_url: previewPub.publicUrl,
      folder_id: folderId,
      panel: activePanel,
    }).select('id').single();
    if (dbErr) throw dbErr;

    // 2) Background: original at admin-chosen quality
    (async () => {
      try {
        const original = await compressImage(file, 4000, 4000, uploadQuality / 100).catch(() => file);
        const origName = `${fileId}_original.${ext}`;
        const { error: oErr } = await supabase.storage.from('photos').upload(origName, original, {
          cacheControl: '3600',
          contentType: original.type || 'image/jpeg',
        });
        if (oErr) throw oErr;
        const { data: origPub } = supabase.storage.from('photos').getPublicUrl(origName);
        await supabase.from('photos').update({ raw_image_url: origPub.publicUrl }).eq('id', inserted!.id);
      } catch (e) {
        console.error('Background original upload failed', file.name, e);
      }
    })();
  };

  // Parallel uploader — runs N uploads concurrently for max speed
  const uploadFilesParallel = async (
    files: File[],
    folderId: string,
    concurrency = 6,
    onProgress?: (done: number, total: number) => void
  ) => {
    let done = 0;
    const total = files.length;
    let cursor = 0;
    const worker = async () => {
      while (cursor < total) {
        const idx = cursor++;
        const f = files[idx];
        try {
          await uploadSingleFile(f, folderId);
        } catch (e) {
          console.error('upload failed', f.name, e);
        }
        done++;
        onProgress?.(done, total);
      }
    };
    const workers = Array.from({ length: Math.min(concurrency, total) }, worker);
    await Promise.all(workers);
  };

  // ── Watch Folder Agent with Auto-Scan ──
  const isMediaFile = (name: string, type?: string) => {
    if (type) return type.startsWith('image/') || type.startsWith('video/');
    const ext = name.split('.').pop()?.toLowerCase() || '';
    return ['jpg','jpeg','png','gif','webp','bmp','svg','mp4','webm','mov','avi','mkv'].includes(ext);
  };

  const autoScanDirectory = useCallback(async () => {
    const dirHandle = dirHandleRef.current;
    const folderId = watchFolderId;
    if (!dirHandle || !folderId || isScanning.current) return;

    isScanning.current = true;
    try {
      const newFiles: File[] = [];
      for await (const entry of (dirHandle as any).values()) {
        if (entry.kind === 'file') {
          const file: File = await entry.getFile();
          if (isMediaFile(file.name, file.type) && !watchedFilesRef.current.has(file.name)) {
            newFiles.push(file);
          }
        }
      }

      if (newFiles.length > 0) {
        const timestamp = new Date().toLocaleTimeString();
        setWatchLog((prev) => [...prev, `[${timestamp}] 🆕 Found ${newFiles.length} new file(s), uploading...`]);
        await uploadFilesParallel(newFiles, folderId, 6);
        newFiles.forEach((f) => watchedFilesRef.current.add(f.name));
        setWatchedFileNames(new Set(watchedFilesRef.current));
        setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ✅ Auto-uploaded ${newFiles.length} file(s)`]);
        fetchFolders();
        toast({ title: `Auto-uploaded ${newFiles.length} new file(s)` });
      }
    } catch (err: any) {
      setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ❌ Scan error: ${err.message}`]);
    } finally {
      isScanning.current = false;
    }
  }, [watchFolderId, fetchFolders]);

  // Auto-scan interval using directory handle
  useEffect(() => {
    if (watching && hasDirectoryAccess && dirHandleRef.current) {
      watchIntervalRef.current = setInterval(() => {
        autoScanDirectory();
      }, scanInterval * 1000);
      return () => {
        if (watchIntervalRef.current) clearInterval(watchIntervalRef.current);
      };
    }
    return () => {
      if (watchIntervalRef.current) clearInterval(watchIntervalRef.current);
    };
  }, [watching, hasDirectoryAccess, scanInterval, autoScanDirectory]);

  const startWatchAgent = async () => {
    try {
      const dirHandle = await (window as any).showDirectoryPicker({ mode: 'read' });
      dirHandleRef.current = dirHandle;
      const folderName = dirHandle.name;
      setWatchFolderName(folderName);
      setHasDirectoryAccess(true);

      // Create DB folder
      const { data: newFolder, error } = await supabase
        .from('folders')
        .insert({ name: `📂 ${folderName} (watched)` })
        .select()
        .single();

      if (error || !newFolder) {
        toast({ title: 'Error', description: error?.message, variant: 'destructive' });
        return;
      }

      setWatchFolderId(newFolder.id);
      setWatching(true);
      setWatchLog([`[${new Date().toLocaleTimeString()}] 👁️ Watching "${folderName}" — auto-scanning every ${scanInterval}s`]);

      // Initial scan
      const files: File[] = [];
      for await (const entry of (dirHandle as any).values()) {
        if (entry.kind === 'file') {
          const file: File = await entry.getFile();
          if (isMediaFile(file.name, file.type)) {
            files.push(file);
            watchedFilesRef.current.add(file.name);
          }
        }
      }
      setWatchedFileNames(new Set(watchedFilesRef.current));

      if (files.length > 0) {
        setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] 📤 Uploading ${files.length} existing file(s)...`]);
        await uploadFilesParallel(files, newFolder.id, 6);
        setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ✅ Uploaded ${files.length} file(s)`]);
        fetchFolders();
      }

      toast({ title: 'Watch Agent started', description: `Auto-scanning "${folderName}" every ${scanInterval}s` });
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      // Fallback for cross-origin iframes
      setHasDirectoryAccess(false);
      toast({
        title: 'Auto-scan not available in preview',
        description: 'Open the published site for auto-scan. Using manual re-scan fallback.',
        variant: 'destructive',
      });
      watchInputRef.current?.click();
    }
  };

  // Fallback: manual re-scan via file input
  const handleWatchFolderSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const firstFile = files[0];
    const relativePath = (firstFile as any).webkitRelativePath || firstFile.name;
    const folderName = relativePath.split('/')[0] || 'Watched Folder';
    setWatchFolderName(folderName);

    const mediaFiles = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );

    if (mediaFiles.length === 0) {
      toast({ title: 'No media files found', variant: 'destructive' });
      return;
    }

    let folderId = watchFolderId;
    if (!folderId) {
      const { data: newFolder, error } = await supabase
        .from('folders')
        .insert({ name: `📂 ${folderName} (watched)` })
        .select()
        .single();

      if (error || !newFolder) {
        toast({ title: 'Error', description: error?.message, variant: 'destructive' });
        return;
      }
      folderId = newFolder.id;
      setWatchFolderId(folderId);
    }

    const newFiles = mediaFiles.filter((f) => !watchedFilesRef.current.has(f.name));

    if (newFiles.length > 0) {
      setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] 🆕 Found ${newFiles.length} new file(s), uploading...`]);
      setUploading(true);
      setUploadProgress({ current: 0, total: newFiles.length });

      try {
        await uploadFilesParallel(newFiles, folderId!, 6, (done, t) => {
          setUploadProgress({ current: done, total: t });
        });
        newFiles.forEach((f) => watchedFilesRef.current.add(f.name));
        setWatchedFileNames(new Set(watchedFilesRef.current));
        setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ✅ Uploaded ${newFiles.length} file(s)`]);
        fetchFolders();
        if (selectedFolder?.id === folderId) fetchFolderPhotos(folderId!);
        toast({ title: `Uploaded ${newFiles.length} new file(s)` });
      } catch (err: any) {
        toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
      } finally {
        setUploading(false);
        setUploadProgress({ current: 0, total: 0 });
      }
    } else {
      setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ✅ No new files — all ${mediaFiles.length} already uploaded`]);
    }

    setWatching(true);
    if (watchInputRef.current) watchInputRef.current.value = '';
  };

  const stopWatching = () => {
    setWatching(false);
    setWatchFolderName('');
    setWatchFolderId(null);
    setHasDirectoryAccess(false);
    dirHandleRef.current = null;
    watchedFilesRef.current = new Set();
    setWatchedFileNames(new Set());
    if (watchIntervalRef.current) clearInterval(watchIntervalRef.current);
    setWatchLog((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ⏹️ Watch Agent stopped`]);
    toast({ title: 'Watch Agent stopped' });
  };

  const deleteFolder = async (folder: FolderType) => {
    const { data: photos } = await supabase
      .from('photos')
      .select('id, image_url')
      .eq('folder_id', folder.id);

    if (photos && photos.length > 0) {
      const fileNames = photos.map((p) => {
        const url = new URL(p.image_url);
        return url.pathname.split('/').pop()!;
      });
      await supabase.storage.from('photos').remove(fileNames);
      await supabase.from('photos').delete().eq('folder_id', folder.id);
    }

    const { error } = await supabase.from('folders').delete().eq('id', folder.id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Folder deleted' });
      if (selectedFolder?.id === folder.id) {
        setSelectedFolder(null);
        setFolderPhotos([]);
      }
      fetchFolders();
    }
  };

  const handleUploadToFolder = async (files: FileList | null) => {
    if (!files || !selectedFolder) return;
    setUploading(true);
    const total = files.length;
    setUploadProgress({ current: 0, total });

    try {
      await uploadFilesParallel(Array.from(files), selectedFolder.id, 6, (done, t) => {
        setUploadProgress({ current: done, total: t });
      });

      toast({ title: 'Uploaded!', description: `${total} file(s) added to ${selectedFolder.name}` });
      fetchFolderPhotos(selectedFolder.id);
      fetchFolders();
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
      setUploadProgress({ current: 0, total: 0 });
    }
  };

  const deletePhoto = async (photo: Photo) => {
    try {
      const url = new URL(photo.image_url);
      const fileName = url.pathname.split('/').pop()!;
      await supabase.storage.from('photos').remove([fileName]);
      await supabase.from('photos').delete().eq('id', photo.id);
      setFolderPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      fetchFolders();
      toast({ title: 'Photo deleted' });
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Folder */}
      <div className="glass-card rounded-xl p-6 space-y-4">
        <h3 className="font-display text-xl text-foreground flex items-center gap-2">
          <FolderPlus className="w-5 h-5 text-accent" />
          Folders
        </h3>
        <div className="flex gap-2">
          <Input
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="New folder name..."
            onKeyDown={(e) => e.key === 'Enter' && createFolder()}
          />
          <Button onClick={createFolder} disabled={creatingFolder || !newFolderName.trim()}>
            <FolderPlus className="w-4 h-4 mr-1" /> Create
          </Button>
        </div>

        {/* Import from Computer Folder */}
        <div>
          <input
            ref={folderInputRef}
            type="file"
            className="hidden"
            multiple
            onChange={(e) => handleComputerFolder(e.target.files)}
            {...({ webkitdirectory: '', directory: '' } as any)}
          />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => folderInputRef.current?.click()}
            disabled={uploading}
          >
            <FolderOpen className="w-4 h-4 mr-2" />
            {uploading ? `Uploading ${uploadProgress.current}/${uploadProgress.total}...` : 'Import Folder from Computer'}
          </Button>
        </div>

        {/* Watch Folder Agent */}
        <div className="border border-border rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-sm text-foreground flex items-center gap-2">
              <FolderSync className="w-4 h-4 text-accent" />
              Watch Folder Agent
            </h4>
            {watching ? (
              <div className="flex gap-2">
                {!hasDirectoryAccess && (
                  <Button variant="outline" size="sm" onClick={() => watchInputRef.current?.click()} disabled={uploading}>
                    <RefreshCw className="w-3.5 h-3.5 mr-1" /> Re-scan Folder
                  </Button>
                )}
                <Button variant="destructive" size="sm" onClick={stopWatching}>
                  <EyeOff className="w-3.5 h-3.5 mr-1" /> Stop
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={startWatchAgent} disabled={uploading}>
                <Eye className="w-3.5 h-3.5 mr-1" /> Start Watch Agent
              </Button>
            )}
          </div>
          <input
            ref={watchInputRef}
            type="file"
            className="hidden"
            multiple
            onChange={(e) => handleWatchFolderSelect(e.target.files)}
            {...({ webkitdirectory: '', directory: '' } as any)}
          />

          {watching && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-accent/60"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent"></span>
                </span>
                <span className="text-muted-foreground font-body">
                  Watching <span className="text-foreground font-medium">"{watchFolderName}"</span> — {watchedFileNames.size} files tracked
                </span>
              </div>
              {hasDirectoryAccess ? (
                <div className="flex items-center gap-2">
                  <p className="text-xs text-accent font-body font-medium">
                    🔄 Auto-scanning every {scanInterval}s — new files upload automatically!
                  </p>
                  <select
                    value={scanInterval}
                    onChange={(e) => setScanInterval(Number(e.target.value))}
                    className="text-xs bg-secondary border border-border rounded px-2 py-1 text-foreground"
                  >
                    <option value={3}>3s</option>
                    <option value={5}>5s</option>
                    <option value={10}>10s</option>
                    <option value={30}>30s</option>
                  </select>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground font-body">
                  Manual mode — click <strong>"Re-scan Folder"</strong> to detect new files. Use the published site for auto-scan.
                </p>
              )}
              <div className="bg-secondary/50 rounded-md p-3 max-h-40 overflow-y-auto text-xs font-mono text-muted-foreground space-y-1">
                {watchLog.slice(-12).map((log, i) => (
                  <div key={i}>{log}</div>
                ))}
              </div>
            </div>
          )}
          {!watching && (
            <p className="text-xs text-muted-foreground font-body">
              Select a folder to monitor. New files added to the folder will be auto-uploaded.
            </p>
          )}
        </div>

        {/* Folder List */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {folders.map((folder) => (
            <motion.div
              key={folder.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`relative group rounded-lg border p-4 cursor-pointer transition-all ${
                selectedFolder?.id === folder.id
                  ? 'border-accent bg-accent/10'
                  : 'border-border hover:border-primary/50 hover:bg-card/50'
              }`}
              onClick={() => setSelectedFolder(folder)}
            >
              <div className="flex flex-col items-center gap-2">
                <Folder className={`w-8 h-8 ${selectedFolder?.id === folder.id ? 'text-accent' : 'text-muted-foreground'}`} />
                <span className="font-display text-sm text-foreground text-center truncate w-full">{folder.name}</span>
                <span className="text-xs text-muted-foreground">{folder.photo_count} photos</span>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <button
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-destructive/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3 text-destructive-foreground" />
                  </button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete folder "{folder.name}"?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently delete the folder and all {folder.photo_count} photos inside it.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => deleteFolder(folder)}>Delete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Selected Folder Content */}
      <AnimatePresence>
        {selectedFolder && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="glass-card rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl text-foreground flex items-center gap-2">
                <Folder className="w-5 h-5 text-accent" />
                {selectedFolder.name}
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground text-sm font-body">{folderPhotos.length} photos</span>
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAutoRefresh(!autoRefresh)}
                  className={autoRefresh ? 'text-accent' : 'text-muted-foreground'}
                >
                  <RefreshCw className={`w-4 h-4 mr-1 ${autoRefresh ? 'animate-spin' : ''}`} style={autoRefresh ? { animationDuration: '3s' } : {}} />
                  {autoRefresh ? 'Auto-refresh ON' : 'Auto-refresh OFF'}
                </Button>
              </div>
            </div>

            {/* Upload to folder */}
            <div
              className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all border-border hover:border-accent/50 hover:bg-accent/5"
              onClick={() => fileRef.current?.click()}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => handleUploadToFolder(e.target.files)}
              />
              <div className="flex flex-col items-center gap-2">
                <Upload className="w-10 h-10 text-muted-foreground" />
                <p className="font-display text-lg text-foreground">
                  {uploading ? `Uploading ${uploadProgress.current}/${uploadProgress.total}...` : 'Upload to this folder'}
                </p>
                <p className="text-sm text-muted-foreground">Tap to select images or videos</p>
              </div>
            </div>

            {/* Photos Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              <AnimatePresence>
                {folderPhotos.map((photo) => (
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
                        <button className="absolute top-1 right-1 w-7 h-7 rounded-full bg-destructive/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Trash2 className="w-3.5 h-3.5 text-destructive-foreground" />
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete photo?</AlertDialogTitle>
                          <AlertDialogDescription>This will permanently remove the photo.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => deletePhoto(photo)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {folderPhotos.length === 0 && (
              <div className="text-center py-8">
                <Image className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground font-body">No photos in this folder yet</p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default FolderManager;
