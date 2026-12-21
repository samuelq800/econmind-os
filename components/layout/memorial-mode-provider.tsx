"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useSelectedBeta } from "@/components/layout/beta-edition-switch";
import { christmasSeason, localWishKey } from "@/lib/christmas";
import { MEMORIAL_MODE } from "@/lib/memorial-mode";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type MemorialState = {
  enabled: boolean;
  christmas: boolean;
  showChristmas: boolean;
  christmasMember: boolean;
  seasonal: boolean;
  shared: boolean;
  postReady: boolean;
  busy: boolean;
  error: string | null;
  toggle: (theme?: "memorial" | "christmas") => Promise<void>;
};

const MemorialContext = createContext<MemorialState | null>(null);

export function MemorialModeProvider({ children }: { children: ReactNode }) {
  const { user, loading, viewerLoading, viewerAccess, roleLoading, profileError } = useAuth();
  const betaUserId = !loading && !viewerLoading && !viewerAccess && !roleLoading &&
    !profileError && user && !user.is_anonymous ? user.id : undefined;
  const beta = useSelectedBeta(betaUserId);
  const [enabled, setEnabled] = useState(MEMORIAL_MODE.enabled);
  const [christmas, setChristmas] = useState(false);
  const [seasonal, setSeasonal] = useState(false);
  const [shared, setShared] = useState(false);
  const [postReady, setPostReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const writing = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    let legacy = false;
    let active = true;
    const refresh = async () => {
      const seasonal = christmasSeason(Date.now());
      setSeasonal(seasonal);
      if (!seasonal) {
        setChristmas(false);
        try {
          localStorage.removeItem(localWishKey);
        } catch {
          /* Storage disabled */
        }
      }
      if (!client) {
        setChristmas(seasonal);
        return;
      }
      if (writing.current) return;
      const requestGeneration = generation.current;
      try {
        if (seasonal && !legacy) {
          // A Pages deployment may precede the owner's manual SQL install.
          // Preserve the original holiday and Beta audience until the final migration.
          let result = await client.rpc("christmas_post_status_2026");
          if (!active || requestGeneration !== generation.current) return;
          if (result.error?.code === "PGRST202" || result.error?.code === "42883")
            result = await client.rpc("get_christmas_modes");
          if (!active || requestGeneration !== generation.current) return;
          if (result.error?.code === "PGRST202") legacy = true;
          else {
            const modes = result.data;
            if (
              !result.error &&
              typeof modes?.memorial === "boolean" &&
              typeof modes?.christmas === "boolean"
            ) {
              setEnabled(modes.memorial);
              setChristmas(modes.christmas && christmasSeason(Date.now()));
              setPostReady(modes.post2026 === true);
              setShared(true);
            }
            return;
          }
        }
        const { data, error } = await client.rpc("get_memorial_mode");
        if (
          active &&
          requestGeneration === generation.current &&
          !error &&
          typeof data === "boolean"
        ) {
          setEnabled(data);
          setChristmas(legacy && christmasSeason(Date.now()));
        }
      } catch {
        // Retain the last confirmed setting and retry on the next refresh.
      }
    };
    queueMicrotask(() => {
      if (active) void refresh();
    });
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const showChristmas = seasonal && christmas && !enabled;

  useEffect(() => {
    if (enabled) document.body.dataset.memorial = "on";
    else delete document.body.dataset.memorial;
    if (showChristmas)
      document.body.dataset.christmas = "on";
    else delete document.body.dataset.christmas;
    return () => {
      delete document.body.dataset.memorial;
      delete document.body.dataset.christmas;
    };
  }, [enabled, showChristmas]);

  const toggle = useCallback(
    async (theme: "memorial" | "christmas" = "memorial") => {
      const client = getSupabaseBrowserClient();
      if (!client || busy || writing.current) return;
      generation.current += 1;
      writing.current = true;
      setBusy(true);
      setError(null);
      try {
        const { data, error } =
          theme === "memorial"
            ? await client.rpc("set_memorial_mode", { p_enabled: !enabled })
            : await client.rpc("set_christmas_mode", { p_enabled: !christmas });
        if (error) throw error;
        if (typeof data !== "boolean") throw new Error("Invalid response");
        if (theme === "memorial") setEnabled(data);
        else setChristmas(data);
      } catch {
        setError("Could not update site theme. Please try again.");
      } finally {
        generation.current += 1;
        writing.current = false;
        setBusy(false);
      }
    },
    [enabled, busy, christmas],
  );

  return (
    <MemorialContext.Provider
      value={{ enabled, christmas, showChristmas, christmasMember: beta, seasonal, shared, postReady, busy, error, toggle }}
    >
      {children}
    </MemorialContext.Provider>
  );
}

export function useMemorialMode() {
  const state = useContext(MemorialContext);
  if (!state) throw new Error("MemorialModeProvider missing");
  return state;
}
