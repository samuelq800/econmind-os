// Review-only Edge adapter: outside supabase/functions until isolated validation.
import { createActivityArchiveMediaGate } from "./gate.mjs";

Deno.serve(createActivityArchiveMediaGate({
  enabled: Deno.env.get("ACTIVITY_ARCHIVE_BETA_MEDIA_ENABLED") === "true",
  supabaseUrl: Deno.env.get("SUPABASE_URL"),
  publicKey: Deno.env.get("SUPABASE_ANON_KEY"),
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  allowedOrigin: Deno.env.get("ACTIVITY_ARCHIVE_BETA_ORIGIN"),
}));
