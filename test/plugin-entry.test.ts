import { describe, expect, it } from "vitest";
import plugin from "../src/index.js";

function fakeApi(config: Record<string, unknown>) {
  const tools: { name: string; execute: (id: string, p: Record<string, unknown>) => Promise<{ content: { text: string }[] }> }[] = [];
  const logs: string[] = [];
  return {
    api: {
      pluginConfig: config,
      logger: { info: (m: string) => logs.push(m), warn: (m: string) => logs.push(m) },
      registerTool: (t: (typeof tools)[number]) => tools.push(t),
    },
    tools,
    logs,
  };
}

describe("plugin entry", () => {
  it("registers six tools by default and three in readOnly mode", () => {
    const a = fakeApi({ appleId: "a@b.com", appPassword: "x" });
    (plugin as unknown as { register: (api: unknown) => void }).register(a.api);
    expect(a.tools.map((t) => t.name)).toEqual([
      "icloud_calendar_list",
      "icloud_calendar_events",
      "icloud_calendar_get",
      "icloud_calendar_create",
      "icloud_calendar_update",
      "icloud_calendar_delete",
    ]);
    const b = fakeApi({ appleId: "a@b.com", appPassword: "x", readOnly: true });
    (plugin as unknown as { register: (api: unknown) => void }).register(b.api);
    expect(b.tools.map((t) => t.name)).toEqual(["icloud_calendar_list", "icloud_calendar_events", "icloud_calendar_get"]);
  });

  it("returns a structured not_configured error instead of throwing", async () => {
    const a = fakeApi({});
    delete process.env.ICLOUD_APPLE_ID;
    delete process.env.ICLOUD_APP_PASSWORD;
    (plugin as unknown as { register: (api: unknown) => void }).register(a.api);
    const res = await a.tools[0].execute("1", {});
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.success).toBe(false);
    expect(parsed.error.code).toBe("not_configured");
    expect(a.logs.some((l) => l.includes("not configured"))).toBe(true);
  });

  it("does not cache a configuration error", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("", { status: 401 })) as typeof fetch;
    delete process.env.ICLOUD_APP_PASSWORD;
    try {
      const a = fakeApi({ appleId: "a@b.com" });
      (plugin as unknown as { register: (api: unknown) => void }).register(a.api);
      const first = JSON.parse((await a.tools[0].execute("1", {})).content[0].text);
      expect(first.error.code).toBe("not_configured");
      process.env.ICLOUD_APP_PASSWORD = "abcd-efgh-ijkl-mnop";
      const second = JSON.parse((await a.tools[0].execute("2", {})).content[0].text);
      expect(second.error.code).toBe("auth_failed");
    } finally {
      delete process.env.ICLOUD_APP_PASSWORD;
      globalThis.fetch = realFetch;
    }
  });
});
