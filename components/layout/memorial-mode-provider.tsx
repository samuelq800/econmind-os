"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { MEMORIAL_MODE } from "@/lib/memorial-mode";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type MemorialState = {
  enabled: boolean;
  busy: boolean;
  error: string | null;
  toggle: () => Promise<void>;
};

const MemorialContext = createContext<MemorialState | null>(null);

export function MemorialModeProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(MEMORIAL_MODE.enabled);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const writing = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    const refresh = async () => {
      if (writing.current) return;
      const requestGeneration = generation.current;
      try {
        const { data, error } = await client.rpc("get_memorial_mode");
        if (active && requestGeneration === generation.current && !error && typeof data === "boolean") setEnabled(data);
      } catch {
        // Retain the last confirmed setting and retry on the next refresh.
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  useEffect(() => {
    if (enabled) document.body.dataset.memorial = "on";
    else delete document.body.dataset.memorial;
    return () => { delete document.body.dataset.memorial; };
  }, [enabled]);

  const toggle = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client || busy || writing.current) return;
    generation.current += 1;
    writing.current = true;
    setBusy(true);
    setError(null);
    try {
      const { data, error } = await client.rpc("set_memorial_mode", { p_enabled: !enabled });
      if (error) throw error;
      if (typeof data !== "boolean") throw new Error("Invalid response");
      setEnabled(data);
    } catch {
      setError("Could not update memorial mode. Please try again.");
    } finally {
      generation.current += 1;
      writing.current = false;
      setBusy(false);
    }
  }, [enabled, busy]);

  return <MemorialContext.Provider value={{ enabled, busy, error, toggle }}>{children}</MemorialContext.Provider>;
}

export function useMemorialMode() {
  const state = useContext(MemorialContext);
  if (!state) throw new Error("MemorialModeProvider missing");
  return state;
}
