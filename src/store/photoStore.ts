import { create } from 'zustand';

export interface Photo {
  id: string;
  file: File;
  url: string;
  uploaderName: string;
  uploadedAt: Date;
  message?: string;
}

interface PhotoStore {
  photos: Photo[];
  addPhoto: (photo: Omit<Photo, 'id' | 'uploadedAt'>) => void;
  removePhoto: (id: string) => void;
}

export const usePhotoStore = create<PhotoStore>((set) => ({
  photos: [],
  addPhoto: (photo) =>
    set((state) => ({
      photos: [
        {
          ...photo,
          id: crypto.randomUUID(),
          uploadedAt: new Date(),
        },
        ...state.photos,
      ],
    })),
  removePhoto: (id) =>
    set((state) => ({
      photos: state.photos.filter((p) => p.id !== id),
    })),
}));
