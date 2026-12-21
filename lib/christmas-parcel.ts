import { deliveryOpen, christmasSeason } from "./christmas";
import { getSupabaseBrowserClient } from "./supabase/client";

export type Letter = {
  owner: string;
  sealed: boolean;
  delivery: boolean;
  collected: boolean;
  message: string | null;
};
export function readLetter(
  value: unknown,
  owner: string,
  opening = false,
): Letter {
  const data = value as Letter | null;
  if (
    !data ||
    data.owner !== owner ||
    typeof data.sealed !== "boolean" ||
    typeof data.collected !== "boolean" ||
    typeof data.delivery !== "boolean" ||
    (data.message !== null &&
      (!opening ||
        !data.sealed ||
        !data.delivery ||
        typeof data.message !== "string" ||
        [...data.message].length > 120))
  ) {
    throw new Error("Could not confirm your letter");
  }
  return data;
}

export async function letterRequest(
  owner: string,
  signal: AbortSignal,
  mode: "status" | "open" | "seal",
  message?: string,
) {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error("Unavailable");
  const req =
    mode === "seal"
      ? client.rpc("seal_christmas_letter_2026", { p_message: message })
      : client.rpc("my_christmas_letter_2026", { p_open: mode === "open" });
  const { data, error } = await req.abortSignal(signal);
  if (error) throw error;
  const letter = readLetter(data, owner, mode === "open");
  if (mode === "seal" && !letter.sealed) throw new Error("Not sealed");
  return letter;
}

export type ChristmasReturn = "wish" | "arrival" | "card" | "board";
const key = "econmind.christmas.2026.intent";
// No message, account details, redirect URL or credential is saved across sign-in.
export function rememberChristmas(action: ChristmasReturn) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ action, at: Date.now() }));
  } catch {
    /* Sign-in still works. */
  }
}
export function resumeChristmas(now: number): ChristmasReturn | null {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const v = JSON.parse(raw ?? "null");
    if (
      !v ||
      !Number.isFinite(v.at) ||
      now < v.at ||
      now - v.at > 15 * 60 * 1000 ||
      !christmasSeason(now)
    )
      return null;
    if (v.action === "wish" || v.action === "board") return v.action;
    if (deliveryOpen(now) && (v.action === "arrival" || v.action === "card"))
      return v.action;
  } catch {
    /* Private browsing can disable storage. */
  }
  return null;
}
