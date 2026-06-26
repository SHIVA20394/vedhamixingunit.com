import { useRef, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, X, ScanFace, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface FaceCaptureProps {
  onCapture: (base64: string) => void;
  onSkip: () => void;
  isMatching: boolean;
}

const FaceCapture = ({ onCapture, onSkip, isMatching }: FaceCaptureProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const startCamera = useCallback(async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.onloadedmetadata = () => setCameraReady(true);
      }
    } catch {
      setCameraError('Camera access denied. You can still browse all photos.');
    }
  }, []);

  useEffect(() => {
    startCamera();
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const capture = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, 640, 480);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1];
    stream?.getTracks().forEach((t) => t.stop());
    onCapture(base64);
  };

  if (cameraError) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-center gap-4 py-8"
      >
        <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center">
          <Camera className="w-7 h-7 text-muted-foreground" />
        </div>
        <p className="text-muted-foreground text-sm text-center max-w-xs">{cameraError}</p>
        <Button variant="outline" onClick={onSkip}>Browse All Photos</Button>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-4 py-6"
    >
      <div className="flex items-center gap-2 mb-2">
        <ScanFace className="w-5 h-5 text-accent" />
        <h3 className="font-display text-lg text-foreground">Face Recognition</h3>
      </div>
      <p className="text-muted-foreground text-sm text-center max-w-xs mb-2">
        Take a selfie to find your photos automatically
      </p>

      <div className="relative rounded-xl overflow-hidden border-2 border-accent/30 w-[280px] h-[210px] bg-foreground/5">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover mirror"
          style={{ transform: 'scaleX(-1)' }}
        />
        {!cameraReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/80">
            <Loader2 className="w-6 h-6 animate-spin text-accent" />
          </div>
        )}
        <div className="absolute inset-0 border-[3px] border-accent/20 rounded-xl pointer-events-none" />
      </div>

      <canvas ref={canvasRef} className="hidden" />

      <div className="flex gap-3">
        {isMatching ? (
          <Button disabled className="gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Finding your photos...
          </Button>
        ) : (
          <>
            <Button
              onClick={capture}
              disabled={!cameraReady}
              className="gap-2 bg-accent text-accent-foreground hover:bg-accent/90"
            >
              <Camera className="w-4 h-4" />
              Capture & Find
            </Button>
            <Button variant="ghost" onClick={onSkip}>
              Skip
            </Button>
          </>
        )}
      </div>
    </motion.div>
  );
};

export default FaceCapture;
