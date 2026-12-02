"use client";

import type { ReactNode } from "react";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { MemorialHero } from "./memorial-hero";

export function MemorialHeroSwitch({ children }: { children: ReactNode }) {
  const { enabled } = useMemorialMode();
  return enabled ? <MemorialHero /> : <>{children}</>;
}
