// Public connection details for the native client. Only the anonymous role may be exported.
export const dynamic = "force-static";
export function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({});
  if (!key.startsWith("sb_publishable_")) {
    const token = key.split(".");
    if (
      token.length !== 3 ||
      JSON.parse(Buffer.from(token[1], "base64url").toString()).role !== "anon"
    )
      throw Error("Expected a public Supabase key");
  }
  return Response.json({ url: new URL(url).origin, key });
}
