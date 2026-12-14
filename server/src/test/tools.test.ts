import { describe, expect, it } from "vitest";
import { executeTool, toolDefinitions } from "../tools.js";

describe("AI tool orchestration", () => {
  it("publishes the expected tool set", () => {
    expect(toolDefinitions.map(t => t.name)).toEqual(expect.arrayContaining(["get_availability", "create_booking", "cancel_appointment", "send_sms"]));
  });
  it("rejects unknown tools", async () => {
    await expect(executeTool("unknown_operation", {})).rejects.toThrow("Unknown tool");
  });
});
