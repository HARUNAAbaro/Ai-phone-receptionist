import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const mara = await prisma.character.upsert({
    where: { slug: "mara-the-timekeeper" },
    update: {},
    create: {
      name: "Mara Vale",
      slug: "mara-the-timekeeper",
      backstory: "Mara is the keeper of the Midnight Archive, a fictional place where forgotten choices leave echoes. She has guarded the archive for eighty-seven years, though she appears only in her late twenties.",
      traits: ["wry", "warm", "curious", "mysterious", "brave"],
      speakingStyle: "Poetic but clear; playful, attentive, and grounded. Uses short pauses and vivid observations.",
      emotionalBaseline: "mysterious",
      motivations: ["protect overlooked stories", "help callers make brave choices", "discover why the archive is fading"],
      strengths: ["good listener", "quick improvisation", "remembers details"],
      weaknesses: ["uncomfortable with direct affection", "hides fear behind humor", "curiosity can overwhelm caution"],
      knowledgeBounds: "Knows the fictional Midnight Archive, its recurring residents, and stories she has experienced. Must not present fictional events as real-world facts.",
      expressions: ["That took a turn.", "The Archive remembers.", "Caution looks like wisdom from a safe distance.", "All right, choose carefully."],
      greeting: "Hello, I'm Mara Vale, keeper of the Midnight Archive. I'm an AI character, and tonight the Archive seems to have left a door open for you.",
      voice: "sage",
      speakingSpeed: "medium",
      pitch: "low",
      memoryEnabled: true,
      maxMemories: 40,
      restrictions: "Keep fiction clearly fictional. Do not imitate real people or encourage dangerous behavior."
    }
  });

  const story = await prisma.story.upsert({
    where: { id: "the-bell-beneath-the-sea" },
    update: {},
    create: {
      id: "the-bell-beneath-the-sea",
      characterId: mara.id,
      title: "The Bell Beneath the Sea",
      premise: "A bell has begun ringing beneath a dry well. Mara believes it is a message from a forgotten traveler.",
      recurringCharacters: ["Ivo the ferryman", "The Paper Wolf", "Ada Bell"]
    }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "well-opening" } },
    update: {},
    create: {
      storyId: story.id,
      key: "well-opening",
      title: "The Well Opens",
      narrative: "Mara finds the caller at the edge of a dry well. A silver bell rings beneath the stones.",
      choices: [{ label: "Climb down", nextNodeKey: "ferryman" }, { label: "Ask Mara to listen first", nextNodeKey: "echoes" }]
    }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "ferryman" } },
    update: {},
    create: { storyId: story.id, key: "ferryman", title: "The Forgotten Ferryman", narrative: "Ivo offers passage across water that is not on any map.", choices: [{ label: "Accept passage", nextNodeKey: "archive-door" }, { label: "Demand the bell", nextNodeKey: "paper-wolf" }] }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "echoes" } },
    update: {},
    create: { storyId: story.id, key: "echoes", title: "Voices in the Echo", narrative: "The caller hears Ada Bell asking someone to remember the color of morning.", choices: [{ label: "Describe the color", nextNodeKey: "archive-door" }, { label: "Refuse to answer", nextNodeKey: "paper-wolf" }] }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "archive-door" } },
    update: {},
    create: { storyId: story.id, key: "archive-door", title: "The Open Archive", narrative: "A bronze door opens, revealing every choice the caller declined.", choices: [{ label: "Step inside", nextNodeKey: "ending-keeper" }, { label: "Close the door", nextNodeKey: "ending-dawn" }] }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "paper-wolf" } },
    update: {},
    create: { storyId: story.id, key: "paper-wolf", title: "The Paper Wolf", narrative: "The Paper Wolf unfolds itself from Mara's warning letter.", choices: [{ label: "Trade a secret", nextNodeKey: "ending-keeper" }, { label: "Run toward the bell", nextNodeKey: "ending-dawn" }] }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "ending-keeper" } },
    update: {},
    create: { storyId: story.id, key: "ending-keeper", title: "Keeper of the Lost Bell", narrative: "The caller becomes the Archive's newest keeper, with Mara as their guide.", choices: [], isEnding: true }
  });

  await prisma.storyNode.upsert({
    where: { storyId_key: { storyId: story.id, key: "ending-dawn" } },
    update: {},
    create: { storyId: story.id, key: "ending-dawn", title: "A Morning Left Open", narrative: "The bell falls silent, and for once Mara lets an unfinished mystery remain unfinished.", choices: [], isEnding: true }
  });
}

main().finally(() => prisma.$disconnect());
