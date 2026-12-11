"use client";

import { useCallback, useEffect, useState } from "react";
import { getJson } from "./lib";

interface Loaded<T> {
  url: string | null;
  data: T | null;
  error: string | null;
}

export interface HubData<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Reads one hub endpoint and keeps the answer keyed by its URL, so switching
 * module or filter shows a loading state without writing state inside the
 * effect body.
 */
export function useHubData<T>(url: string | null): HubData<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ url: null, data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const key = url === null ? null : `${url}${url.includes("?") ? "&" : "?"}_=${attempt}`;

  useEffect(() => {
    if (url === null || key === null) return;
    let active = true;
    getJson<T>(url)
      .then((data) => {
        if (active) setLoaded({ url: key, data, error: null });
      })
      .catch((cause) => {
        if (active) {
          setLoaded({ url: key, data: null, error: cause instanceof Error ? cause.message : String(cause) });
        }
      });
    return () => {
      active = false;
    };
  }, [url, key]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const current = loaded.url === key;

  return {
    data: current ? loaded.data : null,
    error: current ? loaded.error : null,
    loading: url !== null && !current,
    reload,
  };
}
