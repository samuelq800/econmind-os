"use client";

import type { ReactNode } from "react";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { BetaChristmas } from "./beta-christmas";
import { MemorialHero } from "./memorial-hero";

export function MemorialHeroSwitch({ children }: { children: ReactNode }) {
  const { enabled } = useMemorialMode();
  return enabled ? <MemorialHero /> : <BetaChristmas>{children}</BetaChristmas>;
}
