import { describe, expect, it, vi } from "vitest";
import {
  parseLaunchStatus,
  readWorldLaunchStatus,
  submitWorldLaunch,
} from "@/lib/season1/world-launch-api";

const receipt = { id: "receipt-1", sha256: "a".repeat(64), committedAt: "2026-12-22T10:00:00.000Z" };
const key = "00000000-0000-4000-8000-000000000001";
const token = "synthetic.test.token";
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

describe("World launch API (synthetic transport only)", () => {
  it("accepts only the explicit hold, ready or committed-receipt states", () => {
    expect(parseLaunchStatus({ status: "hold", readinessVersion: null })).toEqual({ status: "hold", readinessVersion: null });
    expect(parseLaunchStatus({ status: "ready", readinessVersion: "v:1" })).toEqual({ status: "ready", readinessVersion: "v:1" });
    expect(parseLaunchStatus({ status: "started", readinessVersion: null, receipt })).toEqual({ status: "started", readinessVersion: null, receipt });
  });
  it.each([
    { status: "ready", readinessVersion: null },
    { status: "ready", readinessVersion: "x y" },
    { status: "ready", readinessVersion: "x".repeat(257) },
    { status: "hold", readinessVersion: "v1" },
    { status: "started", readinessVersion: null },
    { status: "started", readinessVersion: null, receipt: { ...receipt, sha256: "not-digest" } },
    { status: "ready", readinessVersion: "v1", ok: false },
    { status: "ready", readinessVersion: "v1", ok: true },
    { status: "ready", readinessVersion: "v1", receipt },
    { status: "hold", readinessVersion: null, receipt },
    { status: "started", readinessVersion: null, receipt, unexpected: true },
    { status: "started", readinessVersion: null, receipt: { ...receipt, extra: true } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "2026-02-30T10:00:00.000Z" } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "2026-12-22T24:00:00.000Z" } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "0000-12-22T10:00:00.000Z" } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "2026-12-22T10:00:00Z" } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "2026-12-22T10:00:00.0Z" } },
    { status: "started", readinessVersion: null, receipt: { ...receipt, committedAt: "2026-12-22T10:00:00.00Z" } },


    { ok: true },
  ])("refuses invalid status %#", (invalid) => {
    expect(() => parseLaunchStatus(invalid)).toThrow();
  });
  it("reads the exact HTTPS endpoint with a bearer header, never a URL token or cookie", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({ status: "hold", readinessVersion: null }));
    const signal = new AbortController().signal;
    await expect(readWorldLaunchStatus(token, signal, request)).resolves.toEqual({ status: "hold", readinessVersion: null });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("https://world-api.econmind.group/v1/admin/season-1/status", {
      method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal, cache: "no-store", credentials: "omit", redirect: "error", mode: "cors",
    });
  });
  it("submits only the explicitly supplied version/key and validates a committed receipt", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({ status: "started", readinessVersion: null, receipt }));
    const signal = new AbortController().signal;
    await expect(submitWorldLaunch(token, "v1", key, signal, request)).resolves.toEqual({ status: "started", readinessVersion: null, receipt });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("https://world-api.econmind.group/v1/admin/season-1/start", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": key },
      body: '{"readinessVersion":"v1"}',
      signal, cache: "no-store", credentials: "omit", redirect: "error", mode: "cors",
    });
  });
  it.each([401, 403, 409, 502, 503])("never treats response %s as ready or successful", async (code) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({ status: "ready", readinessVersion: "v1" }, code));
    await expect(readWorldLaunchStatus(token, new AbortController().signal, request)).rejects.toThrow();
    expect(request).toHaveBeenCalledOnce();
  });
  it("does not automatically retry a failed POST; rejects an uncommitted response", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({ status: "ready", readinessVersion: "v1" }));
    await expect(submitWorldLaunch(token, "v1", key, new AbortController().signal, request)).rejects.toThrow();
    expect(request).toHaveBeenCalledOnce();
  });
  it("rejects missing identity without network access", async () => {
    const request = vi.fn<typeof fetch>();
    await expect(readWorldLaunchStatus("", new AbortController().signal, request)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
