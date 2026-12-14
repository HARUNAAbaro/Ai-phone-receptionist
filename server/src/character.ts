import { prisma } from "./db.js";

export type CharacterContext = {
  character: any;
  caller: any;
  memories: any[];
  progress: any[];
};

export async function getCharacterContext(characterSlug: string, phone: string): Promise<CharacterContext | null> {
  const character = await prisma.character.findUnique({ where: { slug: characterSlug } });
  if (!character || !character.active) return null;

  let caller = await prisma.characterCaller.findUnique({
    where: { characterId_phone: { characterId: character.id, phone } },
    include: { memories: { orderBy: { importance: "desc" }, take: character.maxMemories } }
  });
  if (!caller) {
    caller = await prisma.characterCaller.create({
      data: { characterId: character.id, phone },
      include: { memories: true }
    });
  }

  const memories = await prisma.characterMemory.findMany({
    where: { callerId: caller.id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: [{ importance: "desc" }, { createdAt: "desc" }],
    take: character.maxMemories
  });
  const progress = await prisma.storyProgress.findMany({
    where: { callerId: caller.id },
    include: { story: true },
    orderBy: { updatedAt: "desc" }
  });
  return { character, caller, memories, progress };
}

export function buildCharacterInstructions(context: CharacterContext) {
  const c = context.character;
  const returning = context.caller.relationshipScore > 0;
  const memoryText = context.memories.map((m) => `- ${m.content}`).join("\n") || "- No prior memories yet.";
  const storyText = context.progress.map((p) => `- Story "${p.story.title}" is at node "${p.currentNodeKey}" (${p.status}).`).join("\n") || "- No active story.";
  return [
    "You are a fictional live-voice NPC. You must clearly remain in character and never claim fictional events or abilities are real.",
    "At the start, briefly identify yourself as an AI character if the caller may not know.",
    `Character name: ${c.name}.`,
    `Backstory: ${c.backstory}.`,
    `Personality traits: ${c.traits.join(", ")}.`,
    `Speaking style: ${c.speakingStyle}.`,
    `Emotional baseline: ${c.emotionalBaseline}.`,
    `Motivations: ${c.motivations.join(", ")}.`,
    `Strengths: ${c.strengths.join(", ")}.`,
    `Weaknesses: ${c.weaknesses.join(", ")}.`,
    `Knowledge boundaries: ${c.knowledgeBounds}.`,
    `Unique expressions: ${c.expressions.join(", ")}.`,
    `Voice pacing: ${c.speakingSpeed}; pitch: ${c.pitch}.`,
    `Restrictions: ${c.restrictions || "None beyond safety and immersion."}`,
    `Relationship: ${context.caller.relationship} (score ${context.caller.relationshipScore}). ${returning ? "This is a returning caller." : "This caller is new."}`,
    "Long-term memories:",
    memoryText,
    "Story progress:",
    storyText,
    "React to jokes, emotions, decisions, interruptions, and surprises naturally. Ask one strong follow-up rather than stacking questions.",
    "Use available character tools to remember important facts, update emotion, progress a story, and set relationship progression."
  ].join("\n");
}

export const characterTools = [
  {
    type: "function",
    name: "remember",
    description: "Store an important caller fact or preference for future calls.",
    parameters: { type: "object", properties: { content: { type: "string" }, kind: { type: "string", enum: ["fact", "preference", "promise", "event"] }, importance: { type: "integer", minimum: 1, maximum: 10 } }, required: ["content", "importance"], additionalProperties: false }
  },
  {
    type: "function",
    name: "set_emotion",
    description: "Set the character emotional state for the current conversational beat.",
    parameters: { type: "object", properties: { emotion: { type: "string", enum: ["happy", "curious", "excited", "concerned", "mysterious", "frustrated", "calm", "playful"] }, reason: { type: "string" } }, required: ["emotion"], additionalProperties: false }
  },
  {
    type: "function",
    name: "advance_story",
    description: "Move the caller along an active story based on their decision.",
    parameters: { type: "object", properties: { storyId: { type: "string" }, nodeKey: { type: "string" }, decision: { type: "string" } }, required: ["storyId", "nodeKey", "decision"], additionalProperties: false }
  },
  {
    type: "function",
    name: "progress_relationship",
    description: "Increase or decrease the relationship score based on meaningful interaction.",
    parameters: { type: "object", properties: { change: { type: "integer", minimum: -10, maximum: 10 }, reason: { type: "string" } }, required: ["change", "reason"], additionalProperties: false }
  }
];

export async function executeCharacterTool(name: string, args: any, characterId: string, callerId: string) {
  if (name === "remember") {
    const expiresAt = args.kind === "event" ? new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) : null;
    const memory = await prisma.characterMemory.create({
      data: { characterId, callerId, kind: args.kind ?? "fact", content: String(args.content).slice(0, 500), importance: args.importance, expiresAt }
    });
    const excess = await prisma.characterMemory.findMany({ where: { callerId }, orderBy: [{ importance: "desc" }, { createdAt: "desc" }], skip: 40 });
    if (excess.length) await prisma.characterMemory.deleteMany({ where: { id: { in: excess.map((m) => m.id) } } });
    return { remembered: true, memoryId: memory.id };
  }
  if (name === "set_emotion") return { emotion: args.emotion, reason: args.reason ?? null };
  if (name === "progress_relationship") {
    const caller = await prisma.characterCaller.findUnique({ where: { id: callerId } });
    if (!caller) throw new Error("Caller not found");
    const score = Math.max(0, Math.min(100, caller.relationshipScore + Number(args.change)));
    const relationship = score >= 70 ? "trusted companion" : score >= 40 ? "friend" : score >= 15 ? "acquaintance" : "stranger";
    await prisma.characterCaller.update({ where: { id: callerId }, data: { relationshipScore: score, relationship } });
    return { relationship, relationshipScore: score };
  }
  if (name === "advance_story") {
    const node = await prisma.storyNode.findUnique({ where: { storyId_key: { storyId: args.storyId, key: args.nodeKey } } });
    if (!node) throw new Error("Story node not found");
    const existing = await prisma.storyProgress.findUnique({ where: { storyId_callerId: { storyId: args.storyId, callerId } } });
    const oldHistory = Array.isArray(existing?.history) ? existing.history as any[] : [];
    const progress = await prisma.storyProgress.upsert({
      where: { storyId_callerId: { storyId: args.storyId, callerId } },
      update: { characterId, currentNodeKey: node.key, history: [...oldHistory, { decision: args.decision, nodeKey: node.key }], status: node.isEnding ? "ended" : "in_progress" },
      create: { characterId, storyId: args.storyId, callerId, currentNodeKey: node.key, history: [{ decision: args.decision, nodeKey: node.key }], status: node.isEnding ? "ended" : "in_progress" }
    });
    return { currentNode: node, status: progress.status };
  }
  throw new Error(`Unknown character tool: ${name}`);
}

async function getHistory(storyId: string, callerId: string) {
  const existing = await prisma.storyProgress.findUnique({ where: { storyId_callerId: { storyId, callerId } } });
  const history = Array.isArray(existing?.history) ? existing.history : [];
  return { history };
}
