import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Lightweight enter animation. No exit animation / AnimatePresence wait so
 * back/forward navigation is instant (the old `mode="wait"` blocked the new
 * page until the old one finished animating out).
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className="relative z-20">{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      className="relative z-20"
    >
      {children}
    </motion.div>
  );
}
