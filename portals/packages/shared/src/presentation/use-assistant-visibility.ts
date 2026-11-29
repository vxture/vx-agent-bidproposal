"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const key = "jadera-assistant-open";
const read = () => {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
};

/** Navigation never owns the assistant's visibility preference. */
export function useAssistantVisibility() {
  const [open, setOpen] = useState(false);
  const current = useRef(false);
  useEffect(() => {
    current.current = read();
    setOpen(current.current);
    const synchronize = (event: StorageEvent) => {
      if (event.key === key || event.key === null) {
        current.current = read();
        setOpen(current.current);
      }
    };
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, []);
  const update = useCallback(
    (value: boolean | ((previous: boolean) => boolean)) => {
      const next = typeof value === "function" ? value(current.current) : value;
      current.current = next;
      try {
        localStorage.setItem(key, String(next));
      } catch {
        /* Volatile state remains usable. */
      }
      setOpen(next);
    },
    [],
  );
  return [open, update] as const;
}
