import { motion } from 'framer-motion';
import vedhaLogo from '@/assets/vedha-logo.png';

const Index = () => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="text-center flex flex-col items-center gap-6"
      >
        <motion.img
          src={vedhaLogo}
          alt="Vedha Video Mixing Unit"
          className="w-64 h-64 sm:w-80 sm:h-80 object-contain"
          initial={{ rotate: -10 }}
          animate={{ rotate: 0 }}
          transition={{ duration: 1, ease: 'easeOut' }}
        />
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="font-display text-3xl sm:text-4xl font-bold text-foreground"
        >
          Vedha Mixing Unit
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="text-muted-foreground text-lg"
        >
          Video Mixing & Photography
        </motion.p>
      </motion.div>
    </div>
  );
};

export default Index;
