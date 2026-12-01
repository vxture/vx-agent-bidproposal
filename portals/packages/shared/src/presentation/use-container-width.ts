"use client";
import { useEffect, useRef, useState } from "react";

/** Observe the actual layout region without replacing its children. */
export function useContainerWidth<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number>();
  const observed = useRef<T | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (observed.current === element) return;
    observer.current?.disconnect();
    observed.current = element;
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.current.observe(element);
  });
  useEffect(() => () => {
    observer.current?.disconnect();
    observer.current = null;
    observed.current = null;
  }, []);
  return { ref, width };
}
