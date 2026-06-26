import { motion } from 'framer-motion';
import { useState } from 'react';
import { usePhotoStore, Photo } from '@/store/photoStore';
import { Heart, Download } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';

interface PhotoGalleryProps {
  showUploader?: boolean;
}

interface PhotoCardProps {
  photo: Photo;
  index: number;
  selected: boolean;
  onSelect: (id: string, checked: boolean) => void;
  disabled: boolean;
}

const PhotoCard = ({ photo, index, selected, onSelect, disabled }: PhotoCardProps) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: index * 0.05, duration: 0.4 }}
    className="group relative overflow-hidden rounded-lg glass-card"
  >
    <div className="absolute top-2 left-2 z-10">
      <Checkbox
        checked={selected}
        onCheckedChange={(checked) => onSelect(photo.id, checked as boolean)}
        disabled={disabled}
        className="bg-white/80 backdrop-blur-sm"
      />
    </div>
    <div className="aspect-square overflow-hidden">
      <img
        src={photo.url}
        alt={`Photo by ${photo.uploaderName}`}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
      />
    </div>
    <div className="absolute inset-0 bg-gradient-to-t from-foreground/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
    <div className="absolute bottom-0 left-0 right-0 p-3 translate-y-full group-hover:translate-y-0 transition-transform duration-300">
      <p className="text-primary-foreground font-display text-sm">{photo.uploaderName}</p>
      {photo.message && (
        <p className="text-primary-foreground/80 text-xs mt-0.5 line-clamp-2 font-body">{photo.message}</p>
      )}
    </div>
  </motion.div>
);

const PhotoGallery = ({ showUploader }: PhotoGalleryProps) => {
  const photos = usePhotoStore((s) => s.photos);
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);

  const handleSelect = (id: string, checked: boolean) => {
    if (checked && selectedPhotos.length < 5) {
      setSelectedPhotos([...selectedPhotos, id]);
    } else if (!checked) {
      setSelectedPhotos(selectedPhotos.filter(p => p !== id));
    }
  };

  const handleDownload = () => {
    selectedPhotos.forEach(id => {
      const photo = photos.find(p => p.id === id);
      if (photo) {
        const a = document.createElement('a');
        a.href = photo.url;
        a.download = `photo-${photo.uploaderName}-${photo.id}.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    });
  };

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mb-4">
          <Heart className="w-8 h-8 text-muted-foreground" />
        </div>
        <h3 className="font-display text-2xl text-foreground mb-2">No photos yet</h3>
        <p className="text-muted-foreground font-body">
          {showUploader ? 'Be the first to share a moment!' : 'Waiting for guests to upload photos...'}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <p className="text-sm text-muted-foreground">Select up to 5 images to download</p>
        <Button onClick={handleDownload} disabled={selectedPhotos.length === 0}>
          <Download className="w-4 h-4 mr-2" />
          Download Selected ({selectedPhotos.length})
        </Button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {photos.map((photo, i) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={i}
            selected={selectedPhotos.includes(photo.id)}
            onSelect={handleSelect}
            disabled={!selectedPhotos.includes(photo.id) && selectedPhotos.length >= 5}
          />
        ))}
      </div>
    </div>
  );
};

export default PhotoGallery;
