import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Game9KSDK, isEventPacketWithinSizeLimit, MAX_EVENT_PACKET_BYTES, type LaunchBootstrap } from "./index";

const sessionId = "00000000-0000-4000-8000-000000000001";
const ticket = "opaque-launch-ticket-value";
const eventToken = "session-event-credential-value-0123456789";
const parent = { postMessage: vi.fn() };
let messageHandler: ((event: MessageEvent) => void) | undefined;
let sdk: Game9KSDK;
let onReady: Mock<(sessionId: string) => void>;
let onError: Mock<(error: Error) => void>;

function makeBootstrap(overrides: Partial<LaunchBootstrap> = {}): LaunchBootstrap {
  return {
    type: "game9k:launch",
    session_id: sessionId,
    launch_ticket: ticket,
    api_base_url: "https://api.game9k.test/v1",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    ...overrides,
  };
}

function exchangeResponse(overrides: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({
    session_id: sessionId,
    event_token: eventToken,
    expires_at: new Date(Date.now() + 120_000).toISOString(),
    ...overrides,
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

function launch(data: unknown = makeBootstrap()): void {
  messageHandler?.({
    source: parent,
    origin: "https://portal.game9k.test",
    data,
  } as unknown as MessageEvent);
}

function createSdk(): Game9KSDK {
  return new Game9KSDK({
    trustedHostOrigins: ["https://portal.game9k.test"],
    trustedApiOrigins: ["https://api.game9k.test"],
    onReady,
    onError,
  });
}

beforeEach(() => {
  messageHandler = undefined;
  onReady = vi.fn<(sessionId: string) => void>();
  onError = vi.fn<(error: Error) => void>();
  parent.postMessage.mockClear();
  vi.stubGlobal("window", {
    parent,
    addEventListener: vi.fn((_type: string, handler: (event: MessageEvent) => void) => { messageHandler = handler; }),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("fetch", vi.fn());
  sdk = createSdk();
  sdk.start();
});

afterEach(() => {
  sdk.destroy();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Game9KSDK bootstrap security", () => {
  it("requires an explicit API origin allowlist", () => {
    expect(() => new Game9KSDK({ trustedHostOrigins: ["https://portal.game9k.test"], trustedApiOrigins: [] }))
      .toThrow(/trustedApiOrigins/);
  });

  it("rejects wildcard host and API origin allowlists", () => {
    expect(() => new Game9KSDK({
      trustedHostOrigins: ["https://*.game9k.test"],
      trustedApiOrigins: ["https://api.game9k.test"],
    })).toThrow(/exact HTTPS origins/);
    expect(() => new Game9KSDK({
      trustedHostOrigins: ["https://portal.game9k.test"],
      trustedApiOrigins: ["https://*.game9k.test"],
    })).toThrow(/exact HTTPS origins/);
  });

  it("does not accept an API origin outside the allowlist", () => {
    launch(makeBootstrap({ api_base_url: "https://attacker.example/collect" }));
    expect(sdk.isReady()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects malformed expiry and session identifiers", () => {
    launch(makeBootstrap({ expires_at: "not-a-date" }));
    expect(sdk.isReady()).toBe(false);
    expect(onError).toHaveBeenCalledOnce();
    onError.mockClear();
    launch(makeBootstrap({ session_id: "not-a-uuid" }));
    expect(sdk.isReady()).toBe(false);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("rejects launch tickets that are blank, oversized, or contain whitespace", () => {
    for (const launchTicket of ["   ", "ticket with whitespace", "x".repeat(8193)]) {
      launch(makeBootstrap({ launch_ticket: launchTicket }));
      expect(sdk.isReady()).toBe(false);
    }
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(3);
  });

  it("rejects API base URLs containing credentials, query strings, or fragments", () => {
    const invalidUrls = [
      "https://user:password@api.game9k.test/v1",
      "https://api.game9k.test/v1?redirect=https://attacker.example",
      "https://api.game9k.test/v1#fragment",
    ];
    for (const api_base_url of invalidUrls) {
      launch(makeBootstrap({ api_base_url }));
      expect(sdk.isReady()).toBe(false);
    }
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(invalidUrls.length);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a launch ticket with an expired timestamp", () => {
    launch(makeBootstrap({ expires_at: new Date(Date.now() - 1_000).toISOString() }));
    expect(sdk.isReady()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
  });

  it("ignores bootstrap messages from an untrusted origin", () => {
    messageHandler?.({
      source: parent,
      origin: "https://attacker.example",
      data: makeBootstrap(),
    } as unknown as MessageEvent);
    expect(sdk.isReady()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("ignores bootstrap messages not sent by the parent window", () => {
    messageHandler?.({
      source: { postMessage: vi.fn() },
      origin: "https://portal.game9k.test",
      data: makeBootstrap(),
    } as unknown as MessageEvent);
    expect(sdk.isReady()).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("accepts a valid bootstrap and replies only to the trusted parent origin", () => {
    launch();
    expect(sdk.isReady()).toBe(true);
    expect(onReady).toHaveBeenCalledWith(sessionId);
    expect(parent.postMessage).toHaveBeenCalledWith(
      { type: "game9k:ready", sdk_version: "1.0.0" },
      "https://portal.game9k.test",
    );
  });

  it("rejects a second bootstrap after initialization", () => {
    launch();
    launch(makeBootstrap({ launch_ticket: "second-ticket" }));
    expect(onReady).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe("Game9KSDK event delivery", () => {
  beforeEach(() => launch());

  it("sends the launch ticket only to the configured API and accepts 2xx", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const receipt = await sdk.gameStarted();
    expect(receipt.accepted).toBe(true);
    expect(receipt.status).toBe(200);
    expect(fetch).toHaveBeenNthCalledWith(1,
      "https://api.game9k.test/v1/game-sessions/" + sessionId + "/exchange",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: `Bearer ${ticket}` }),
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", redirect: "error",
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(2,
      "https://api.game9k.test/v1/game-sessions/" + sessionId + "/events",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: `Bearer ${eventToken}` }),
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
      }),
    );
  });

  it("exchanges the launch ticket once and reuses only the event credential", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await sdk.gameStarted();
    await sdk.gameCompleted({ result_code: "completed", score: 1 });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/exchange");
    expect(vi.mocked(fetch).mock.calls[1][0]).toContain("/events");
    expect(vi.mocked(fetch).mock.calls[2][0]).toContain("/events");
    expect(vi.mocked(fetch).mock.calls[1][1]?.headers).toMatchObject({ Authorization: `Bearer ${eventToken}` });
    expect(vi.mocked(fetch).mock.calls[2][1]?.headers).toMatchObject({ Authorization: `Bearer ${eventToken}` });
  });

  it("accepts a fresh bootstrap after the event credential expires", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await sdk.gameStarted();
    const now = Date.now();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(now + 180_000);
    await expect(sdk.gameStarted()).rejects.toThrow(/credential expired/i);
    nowSpy.mockRestore();
    launch(makeBootstrap({ launch_ticket: "fresh-launch-ticket-value" }));
    await sdk.gameStarted();
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(vi.mocked(fetch).mock.calls[2][0]).toContain("/exchange");
  });

  it("never replays a launch ticket after an ambiguous exchange network failure", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("offline"));
    await expect(sdk.gameStarted()).rejects.toThrow(/request a fresh game launch/i);
    await expect(sdk.gameStarted()).rejects.toThrow(/not initialized/i);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/exchange");
  });

  it("checks the serialized UTF-8 packet size at the 16 KiB boundary", () => {
    const atLimit = { data: "x".repeat(MAX_EVENT_PACKET_BYTES - 11) };
    const overLimit = { data: "x".repeat(MAX_EVENT_PACKET_BYTES - 10) };
    expect(isEventPacketWithinSizeLimit(atLimit)).toBe(true);
    expect(isEventPacketWithinSizeLimit(overLimit)).toBe(false);
    expect(isEventPacketWithinSizeLimit(undefined)).toBe(false);
    expect(isEventPacketWithinSizeLimit(1n)).toBe(false);
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(isEventPacketWithinSizeLimit(circular)).toBe(false);
  });

  it("keeps the same event ID and sequence when retrying a network failure", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await expect(sdk.gameStarted()).rejects.toThrow(/Network failure/);
    const first = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    const receipt = await sdk.retryPending();
    const second = JSON.parse(String(vi.mocked(fetch).mock.calls[2][1]?.body));
    expect(receipt.event_id).toBe(first.event_id);
    expect(second.event_id).toBe(first.event_id);
    expect(second.sequence).toBe(first.sequence);
  });

  it("does not queue a deterministic 4xx and rolls sequence back", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await expect(sdk.gameStarted()).rejects.toThrow(/400/);
    await expect(sdk.retryPending()).rejects.toThrow(/no pending/i);
    await sdk.gameStarted();
    const packet = JSON.parse(String(vi.mocked(fetch).mock.calls[2][1]?.body));
    expect(packet.sequence).toBe(1);
  });

  it("retries an immutable snapshot if the caller mutates its payload after a network failure", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    const payload = { objective_key: "objective.original", score: 0.75 };
    await expect(sdk.learningObjectiveCompleted(payload)).rejects.toThrow(/Network failure/);
    const first = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    payload.objective_key = "objective.mutated";
    payload.score = 0.1;
    await sdk.retryPending();
    const second = JSON.parse(String(vi.mocked(fetch).mock.calls[2][1]?.body));
    expect(second.event_id).toBe(first.event_id);
    expect(second.sequence).toBe(first.sequence);
    expect(second.payload).toEqual({ objective_key: "objective.original", score: 0.75 });
  });

  it("keeps a 5xx event pending for retry", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await expect(sdk.gameStarted()).rejects.toThrow(/Temporary/);
    await expect(sdk.retryPending()).resolves.toMatchObject({ accepted: true, status: 202 });
  });

  it("rejects NaN scores before sending", async () => {
    await expect(sdk.learningObjectiveCompleted({ objective_key: "objective.one", score: Number.NaN }))
      .rejects.toThrow(/finite number/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
