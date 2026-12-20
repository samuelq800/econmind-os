"use client";

import type { ReactNode } from "react";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { MemorialHero } from "./memorial-hero";

import { ChristmasHero } from "./christmas-hero";

export function MemorialHeroSwitch({ children }: { children: ReactNode }) {
  const { enabled, seasonal, christmas, shared } = useMemorialMode();
  return enabled ? (
    <MemorialHero />
  ) : seasonal && christmas ? (
    <ChristmasHero shared={shared} />
  ) : (
    <>{children}</>
  );
}
