import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: ReactNode;
}

/**
 * Renders modals and bottom sheets directly inside document.body so they
 * escape any parent stacking context (such as <main className="relative z-10">)
 * and always sit cleanly above the mobile bottom navigation bar.
 */
export function ModalPortal({ children }: ModalPortalProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
