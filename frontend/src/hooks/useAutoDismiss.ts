import { useEffect, useRef } from 'react';

export function useAutoDismiss(value: unknown, clear: () => void, ms = 5000) {
  const clearRef = useRef(clear);
  useEffect(() => {
    clearRef.current = clear;
  });

  useEffect(() => {
    if (!value) return;
    const timer = window.setTimeout(() => clearRef.current(), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
}
