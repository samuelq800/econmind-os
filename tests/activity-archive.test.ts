import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  ArchiveError,
  MAX_FILE_BYTES,
  TUS_CHUNK,
  checkUploadLocation,
  createArchiveClient,
  formats,
  resumableEndpoint,
  validateFile,
  type Attachment,
  type Transfer,
} from "@/lib/activity-archive/client";
import {
  accountLoginReturn,
  season1LoginReturn,
} from "@/lib/supabase/post-auth-navigation";

const auth = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  requireSupabaseBrowserClient: () => ({ auth }),
}));
const origin = "http://127.0.0.1:59991";
const endpoint = origin + "/storage/v1/upload/resumable";
const bucket = "os-activity-private";
const actor = "00000000-0000-4000-8000-000000000001";
const entry = "00000000-0000-4000-8000-000000000002";
const id = "00000000-0000-4000-8000-000000000003";
const path = entry + "/" + id + ".mp4";
const slot: Attachment = {
  name: "Recording.mp4",
  mime: "video/mp4",
  size: TUS_CHUNK + 42,
  id,
  path,
  state: "pending",
};
const authorized = (user = actor, anonymous = false) => ({
  data: {
    session: {
      user: { id: user, is_anonymous: anonymous },
      access_token: "fixture",
    },
  },
});
const api = () => createArchiveClient(actor, new AbortController().signal);
function video(): Transfer {
  return {
    source: new File([new Uint8Array(slot.size)], slot.name, {
      type: slot.mime,
    }),
  };
}
const transport = vi.fn<typeof fetch>();
const response = (body: unknown) => Response.json(body);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PROXY_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-only");
  vi.stubGlobal("fetch", transport);
  auth.getSession.mockResolvedValue(authorized());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("native archive access", () => {
  it("retains only the exact archive path after login, including Pages deployments", () => {
    for (const p of ["/activity-archive", "/activity-archive/"]) {
      expect(accountLoginReturn(new URL(origin + "/os" + p), "/os")).toBe(
        "/activity-archive/",
      );
      expect(season1LoginReturn(new URL(origin + p), "")).toBeNull();
    }
    for (const p of [
      "/activity-archive-extra",
      "/activity-archive/1",
      "/activity-archive/?id=value",
      "/activity-archive/#token",
    ]) {
      expect(accountLoginReturn(new URL(origin + p), "")).toBeNull();
    }
  });
  it("keeps the existing World return path", () => {
    const target = "/season1/my-team?country=70#world-office";
    expect(accountLoginReturn(new URL(origin + target), "")).toBe(target);
  });
  it("uses a dedicated private bucket, matching upload sizes and file types", () => {
    const sql = readFileSync(
      "supabase/migrations/20261215071500_activity_archive.sql",
      "utf8",
    );
    expect(sql).toContain("'" + bucket + "', false, " + MAX_FILE_BYTES);
    for (const [ext, mime] of Object.entries(formats)) {
      expect(
        validateFile({
          name: "Activity." + ext.toUpperCase(),
          size: MAX_FILE_BYTES,
        }),
      ).toBe(mime);
      expect(sql).toContain("when '" + ext + "' then '" + mime + "'");
    }
    expect(sql).not.toMatch(
      /delete from storage\.objects|activity_archive_beta|world_v2|grant .* to anon/i,
    );
  });
  it.each([
    "report.html",
    "bad.png.svg",
    "a/b.docx",
    "a\\b.jpg",
    "script.exe",
    "hidden\u202e.docx",
    "bad\n.pdf",
  ])("rejects unsafe name %s", (name) => {
    expect(() => validateFile({ name, size: 123 })).toThrow(ArchiveError);
  });
  it.each([0, -1, 50000001, 1.3])("rejects invalid size %i", (size) => {
    expect(() => validateFile({ name: "recording.mp4", size })).toThrow(
      ArchiveError,
    );
  });
  it("stops before sending anything on sign-out, account switch, anonymous session or abort", async () => {
    for (const value of [
      { data: { session: null } },
      authorized(id),
      authorized(actor, true),
    ]) {
      auth.getSession.mockResolvedValueOnce(value);
      await expect(api().list("mine", 0, "")).rejects.toThrow(ArchiveError);
    }
    const controller = new AbortController();
    controller.abort();
    await expect(
      createArchiveClient(actor, controller.signal).code(),
    ).rejects.toThrow(ArchiveError);
    expect(transport).not.toHaveBeenCalled();
  });
  it("never follows a storage path provided outside the reservation", async () => {
    await expect(
      api().read(entry, { ...slot, path: "../other", state: "ready" }),
    ).rejects.toThrow();
    await expect(api().read(entry, slot)).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
  });
  it("rechecks the user on each download and never retains a signed URL or cached blob", async () => {
    const f = { ...slot, state: "ready" as const, size: 3 };
    transport
      .mockResolvedValueOnce(
        new Response("abc", { headers: { "Content-Type": f.mime } }),
      )
      .mockResolvedValueOnce(
        new Response("private details not for display", { status: 403 }),
      );
    const svc = api();
    expect((await svc.read(entry, f)).size).toBe(3);
    await expect(svc.read(entry, f)).rejects.toThrow("Access denied");
    for (const [url, init] of transport.mock.calls) {
      expect(url).toBe(
        origin + "/storage/v1/object/authenticated/" + bucket + "/" + path,
      );
      expect(init).toMatchObject({
        method: "GET",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        headers: { Authorization: "Bearer fixture" },
      });
    }
  });
  it("rejects completed downloads if sign-out races the response", async () => {
    auth.getSession
      .mockResolvedValueOnce(authorized())
      .mockResolvedValueOnce(authorized(id));
    transport.mockResolvedValueOnce(
      new Response("abc", { headers: { "Content-Type": slot.mime } }),
    );
    await expect(
      api().read(entry, { ...slot, size: 3, state: "ready" }),
    ).rejects.toThrow("Session changed");
  });
});

describe("private transfers", () => {
  it("refuses ambiguous proxy routing before using credentials", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_PROXY_URL",
      "https://archive-test.invalid",
    );
    expect(api).toThrow(ArchiveError);
    expect(auth.getSession).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });
  it("keeps the native proxy and never routes around it for large files", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://archive-upstream.invalid");
    const proxy = "https://archive-test.invalid";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PROXY_URL", proxy);
    transport
      .mockResolvedValueOnce(response(slot))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response(true));
    const svc = api();
    expect(svc.resumable).toBe(false);
    await svc.transfer(entry, video(), vi.fn());
    const requests = transport.mock.calls.map(([r]) => r as Request);
    expect(requests.map((r) => r.url)).toEqual([
      proxy + "/rest/v1/rpc/os_archive_reserve",
      proxy + "/storage/v1/object/" + bucket + "/" + path,
      proxy + "/rest/v1/rpc/os_archive_finish",
    ]);
    expect(requests[1].headers.get("x-upsert")).toBe("false");
    expect(
      requests.every(
        (r) =>
          r.redirect === "error" &&
          r.headers.get("authorization") === "Bearer fixture",
      ),
    ).toBe(true);
    const form = await requests[1].formData();
    expect(form.get("cacheControl")).toBe("0");
    expect((form.get("") as File).size).toBe(slot.size);
  });
  it("allows only a dedicated Supabase TUS authority or loopback, never arbitrary locations", () => {
    const project = "abcdefghijklmnopqrst";
    expect(
      resumableEndpoint("https://" + project + ".supabase.co", false),
    ).toBe(
      "https://" + project + ".storage.supabase.co/storage/v1/upload/resumable",
    );
    expect(resumableEndpoint("https://any.invalid", false)).toBeNull();
    expect(resumableEndpoint(origin, true)).toBeNull();
    expect(checkUploadLocation(endpoint, endpoint + "/abc_DEF-12")).toBe(
      endpoint + "/abc_DEF-12",
    );
    for (const u of [
      null,
      endpoint + "/../public",
      endpoint + "/x?key=data",
      endpoint + "/x#secret",
      endpoint + "/sign/x",
      endpoint + "/%2e%2e",
      endpoint.replace("127.", "user@127.") + "/x",
      "https://other.invalid/x",
    ]) {
      expect(() => checkUploadLocation(endpoint, u)).toThrow();
    }
  });
  it("does not forward a user session to a different TUS origin", async () => {
    transport.mockResolvedValueOnce(response(slot)).mockResolvedValueOnce(
      new Response(null, {
        status: 201,
        headers: { Location: "https://other.invalid/stolen" },
      }),
    );
    await expect(api().transfer(entry, video(), vi.fn())).rejects.toThrow(
      ArchiveError,
    );
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("resumes at the verified offset, then reconciles a lost response without a second write", async () => {
    const resource = endpoint + "/upload-1";
    const chunk = (n: number) =>
      new Response(null, {
        status: 204,
        headers: { "Upload-Offset": String(n) },
      });
    const head = (n: number) =>
      new Response(null, {
        headers: {
          "Upload-Offset": String(n),
          "Upload-Length": String(slot.size),
        },
      });
    transport
      .mockResolvedValueOnce(response(slot))
      .mockResolvedValueOnce(
        new Response(null, { status: 201, headers: { Location: resource } }),
      )
      .mockResolvedValueOnce(head(0))
      .mockResolvedValueOnce(chunk(TUS_CHUNK))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(response(false))
      .mockResolvedValueOnce(head(TUS_CHUNK))
      .mockRejectedValueOnce(new TypeError("simulated disconnect"))
      .mockResolvedValueOnce(response(true));
    const svc = api(),
      task = video(),
      progress = vi.fn();
    await expect(svc.transfer(entry, task, progress)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(5);
    await expect(svc.transfer(entry, task, progress)).rejects.toThrow();
    await svc.transfer(entry, task, progress);
    expect(transport).toHaveBeenCalledTimes(9);
    const chunks = transport.mock.calls.filter(
      ([, init]) => init?.method === "PATCH",
    );
    expect(
      chunks.map(([, init]) => new Headers(init?.headers).get("Upload-Offset")),
    ).toEqual(["0", String(TUS_CHUNK), String(TUS_CHUNK)]);
    expect(chunks.map(([, init]) => (init!.body as Blob).size)).toEqual([
      TUS_CHUNK,
      42,
      42,
    ]);
    expect(progress).toHaveBeenCalledWith(TUS_CHUNK);
    expect(
      transport.mock.calls.filter(([url]) => url === endpoint),
    ).toHaveLength(1);
  });
  it("rejects missing offset and excessive size without sending bytes", async () => {
    transport
      .mockResolvedValueOnce(response(slot))
      .mockResolvedValueOnce(
        new Response(null, {
          status: 201,
          headers: { Location: endpoint + "/test" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, { headers: { "Upload-Length": String(slot.size) } }),
      );
    await expect(api().transfer(entry, video(), vi.fn())).rejects.toThrow(
      ArchiveError,
    );
    expect(
      transport.mock.calls.some(([, options]) => options?.method === "PATCH"),
    ).toBe(false);
  });
  it("withdraws read access before removing an object and only completes after confirmation", async () => {
    transport
      .mockResolvedValueOnce(response(false))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response(true));
    await api().discard(entry, slot);
    expect(transport.mock.calls.map(([, o]) => o?.method)).toEqual([
      "POST",
      "DELETE",
      "POST",
    ]);
    expect(transport.mock.calls[1][1]?.body).toBe(
      JSON.stringify({ prefixes: [slot.path] }),
    );
  });
});
