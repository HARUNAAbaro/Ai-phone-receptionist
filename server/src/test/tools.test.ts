import { describe, expect, it } from "vitest";
import { executeTool, toolDefinitions } from "../tools.js";
import { buildCharacterInstructions, characterTools } from "../character.js";

describe("AI tool orchestration", () => {
  it("publishes the expected tool set", () => {
    expect(toolDefinitions.map(t => t.name)).toEqual(expect.arrayContaining(["get_availability", "create_booking", "cancel_appointment", "send_sms"]));
  });

  describe("Voice NPC character engine", () => {
    it("publishes memory, emotion, story and relationship tools", () => {
      expect(characterTools.map((tool) => tool.name)).toEqual(["remember", "set_emotion", "advance_story", "progress_relationship"]);
    });

    it("builds identity and long-term context instructions", () => {
      const instructions = buildCharacterInstructions({
        character: {
          name: "Mara Vale",
          backstory: "Keeper of the Midnight Archive.",
          traits: ["curious"],
          speakingStyle: "Poetic",
          emotionalBaseline: "mysterious",
          motivations: ["protect stories"],
          strengths: ["listening"],
          weaknesses: ["hides fear"],
          knowledgeBounds: "Fictional world only",
          expressions: ["The Archive remembers"],
          speakingSpeed: "medium",
          pitch: "low",
          restrictions: "No real-world claims"
        },
        caller: { relationship: "friend", relationshipScore: 45 },
        memories: [{ content: "Caller prefers moonlit mysteries" }],
        progress: []
      });
      expect(instructions).toContain("Mara Vale");
      expect(instructions).toContain("friend");
      expect(instructions).toContain("Caller prefers moonlit mysteries");
    });
  });
  it("rejects unknown tools", async () => {
    await expect(executeTool("unknown_operation", {})).rejects.toThrow("Unknown tool");
  });
});
