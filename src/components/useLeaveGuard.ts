import { useEffect } from 'react';

/**
 * Ask before a reload, or a closed tab, throws away work the app does not keep.
 *
 * A drill, a desk case and a mock round keep what they have and come back to it (src/lib/resume.ts).
 * A game does not: each one holds its board in its own shape, and nothing is recorded until the
 * round ends. So the games ask instead, which is the browser's own "leave this page?" prompt.
 */
export function useAskBeforeLosing(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [active]);
}
