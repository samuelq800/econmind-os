"use client";

import { usePathname } from "next/navigation";
import { AuthDialog } from "@/components/auth/auth-dialog";
import { AccountOnboarding } from "@/components/auth/account-onboarding";
import { AuthProvider } from "@/components/auth/auth-provider";
import { RegisteredAppGate } from "@/components/auth/registered-app-gate";
import { AccountDeletionProvider } from "@/components/governance/account-deletion-provider";
import { LegalConsentGate } from "@/components/legal/legal-consent-gate";
import { PolicyAcknowledgementProvider } from "@/components/legal/policy-acknowledgement-provider";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { PwaRegistration } from "@/components/pwa/pwa-registration";
import { MemorialModeProvider } from "@/components/layout/memorial-mode-provider";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { VisualPilot } from "@/components/layout/visual-pilot";

function isStandaloneLiveWorld(pathname: string) {
  return pathname === "/live-world" || pathname.startsWith("/live-world/") || pathname === "/live-auction" || pathname.startsWith("/live-auction/");
}

export function ApplicationShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";

  // A Live World or Live Auction invitation opens a room-only application boundary. It does
  // not initialise, read, or link the visitor's EconMind account session.
  if (isStandaloneLiveWorld(pathname)) return <>{children}</>;

  // Exact, development-only fixture route. The actual /season1/countries page
  // keeps normal account, onboarding and backend authorization boundaries.
  if (process.env.NODE_ENV === "development" && pathname.replace(/\/+$/, "") === "/season1/countries/preview") return <>{children}</>;

  return <ThemeProvider><PwaRegistration /><AuthProvider><MemorialModeProvider><PolicyAcknowledgementProvider><VisualPilot><AccountDeletionProvider><RegisteredAppGate><Navbar />{children}<Footer /></RegisteredAppGate><AuthDialog /><AccountOnboarding /><LegalConsentGate /></AccountDeletionProvider></VisualPilot></PolicyAcknowledgementProvider></MemorialModeProvider></AuthProvider></ThemeProvider>;
}
