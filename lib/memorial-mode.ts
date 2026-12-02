/** Local preview default. Production begins off until the shared setting loads. */
export const MEMORIAL_MODE = {
  enabled: process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MEMORIAL_MODE === "true",
} as const;
