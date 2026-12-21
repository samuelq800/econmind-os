"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { MemorialHero } from "./memorial-hero";

const ChristmasHero = dynamic(() => import("./christmas-hero").then((mod) => mod.ChristmasHero), { ssr: false });

export function MemorialHeroSwitch({ children }: { children: ReactNode }) {
  const { enabled, showChristmas, shared, postReady, christmasMember } = useMemorialMode();
  return enabled ? (
    <MemorialHero />
  ) : showChristmas ? (
    <ChristmasHero shared={shared && (postReady || christmasMember)} member={christmasMember} postReady={postReady} />
  ) : (
    <>{children}</>
  );
}
