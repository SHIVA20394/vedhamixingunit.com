import { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, Camera, Heart, X, Check } from 'lucide-react';
import { usePhotoStore } from '@/store/photoStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const PhotoUploader = () => {
  const [dragOver, setDragOver] = useState(false);
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [uploaded, setUploaded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const addPhoto = usePhotoStore((s) => s.addPhoto);

  const handleFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newPreviews = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews((prev) => [...prev, ...newPreviews]);
  }, []);

  const removePreview = (index: number) => {
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[index].url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleUpload = () => {
    if (!name.trim() || previews.length === 0) return;
    previews.forEach(({ file, url }) => {
      addPhoto({ file, url, uploaderName: name.trim(), message: message.trim() || undefined });
    });
    setPreviews([]);
    setMessage('');
    setUploaded(true);
    setTimeout(() => setUploaded(false), 3000);
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Name input */}
      <div className="space-y-2">
        <label className="font-display text-lg text-foreground">Your Name</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your name..."
          className="bg-card border-border font-body"
        />
      </div>

      {/* Drop zone */}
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
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <motion.div
          animate={{ y: dragOver ? -5 : 0 }}
          className="flex flex-col items-center gap-3"
        >
          <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
            {dragOver ? (
              <Camera className="w-7 h-7 text-accent" />
            ) : (
              <Upload className="w-7 h-7 text-muted-foreground" />
            )}
          </div>
          <p className="font-display text-xl text-foreground">
            {dragOver ? 'Drop your photos here' : 'Share your moments'}
          </p>
          <p className="text-sm text-muted-foreground">
            Drag & drop or tap to select photos
          </p>
        </motion.div>
      </div>

      {/* Previews */}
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
                  <img src={p.url} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={(e) => { e.stopPropagation(); removePreview(i); }}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-foreground/70 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-3.5 h-3.5 text-background" />
                  </button>
                </motion.div>
              ))}
            </div>

            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Leave a sweet message for the couple... (optional)"
              className="bg-card border-border font-body resize-none"
              rows={2}
            />

            <Button
              onClick={handleUpload}
              disabled={!name.trim()}
              className="w-full gold-gradient text-primary-foreground font-display text-lg py-6 hover:opacity-90 transition-opacity border-0"
            >
              <Heart className="w-5 h-5 mr-2" />
              Upload {previews.length} Photo{previews.length > 1 ? 's' : ''}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Success message */}
      <AnimatePresence>
        {uploaded && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex items-center justify-center gap-2 text-primary font-display text-lg"
          >
            <Check className="w-5 h-5" />
            Thank you for sharing your photos!
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PhotoUploader;
