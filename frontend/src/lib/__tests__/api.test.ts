import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, dashboard, submitCommunityReport } from "../api";

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ApiError parsing", () => {
  it("maps a FastAPI string detail + hint onto ApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ detail: "location_id must reference a known location", hint: "try /locations" }, false, 404),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(dashboard()).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      message: "location_id must reference a known location",
      hint: "try /locations",
    });

    const error = await dashboard().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
  });

  it("joins FastAPI validation array details", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          detail: [
            { msg: "Field required", loc: ["body", "severity"] },
            { msg: "Input should be at least 10 characters", loc: ["body", "description"] },
          ],
        },
        false,
        422,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const error = await dashboard().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe(
      "Field required; Input should be at least 10 characters",
    );
  });

  it("turns an unreachable API into a status-0 ApiError", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchMock);

    const error = await dashboard().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toContain("unreachable");
  });
});

describe("submitCommunityReport", () => {
  it("posts FormData without a JSON Content-Type header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 7, status: "open" }, true, 201));
    vi.stubGlobal("fetch", fetchMock);

    const payload = new FormData();
    payload.set("location_name", "River Delta");
    payload.set("category", "sewage_waste");
    payload.set("severity", "high");
    payload.set("description", "Foam and dead fish along the bank.");

    const report = await submitCommunityReport(payload);
    expect(report).toEqual({ id: 7, status: "open" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/reports");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body).toBe(payload);

    const headers = (init.headers ?? {}) as Record<string, string>;
    expect(Object.keys(headers)).toHaveLength(0);
    expect(JSON.stringify(headers).toLowerCase()).not.toContain("content-type");
  });

  it("still sends JSON Content-Type for regular requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await dashboard();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });
});
