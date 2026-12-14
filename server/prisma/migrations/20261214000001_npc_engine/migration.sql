CREATE TABLE "Character" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "backstory" TEXT NOT NULL,
  "traits" TEXT[],
  "speakingStyle" TEXT NOT NULL,
  "emotionalBaseline" TEXT NOT NULL DEFAULT 'calm',
  "motivations" TEXT[],
  "strengths" TEXT[],
  "weaknesses" TEXT[],
  "knowledgeBounds" TEXT NOT NULL,
  "expressions" TEXT[],
  "greeting" TEXT NOT NULL,
  "voice" TEXT NOT NULL DEFAULT 'sage',
  "speakingSpeed" TEXT NOT NULL DEFAULT 'medium',
  "pitch" TEXT NOT NULL DEFAULT 'medium',
  "memoryEnabled" BOOLEAN NOT NULL DEFAULT true,
  "memoryRetentionDays" INTEGER,
  "maxMemories" INTEGER NOT NULL DEFAULT 40,
  "restrictions" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Character_slug_key" ON "Character"("slug");

CREATE TABLE "CharacterCaller" (
  "id" TEXT NOT NULL,
  "characterId" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "displayName" TEXT,
  "relationship" TEXT NOT NULL DEFAULT 'stranger',
  "relationshipScore" INTEGER NOT NULL DEFAULT 0,
  "consentRecorded" BOOLEAN NOT NULL DEFAULT false,
  "retentionDays" INTEGER,
  "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CharacterCaller_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CharacterCaller_characterId_phone_key" ON "CharacterCaller"("characterId", "phone");

CREATE TABLE "CharacterMemory" (
  "id" TEXT NOT NULL,
  "characterId" TEXT NOT NULL,
  "callerId" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'fact',
  "content" TEXT NOT NULL,
  "importance" INTEGER NOT NULL DEFAULT 5,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CharacterMemory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CharacterMemory_characterId_callerId_importance_idx" ON "CharacterMemory"("characterId", "callerId", "importance");

CREATE TABLE "Story" (
  "id" TEXT NOT NULL,
  "characterId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "premise" TEXT NOT NULL,
  "recurringCharacters" TEXT[],
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Story_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StoryNode" (
  "id" TEXT NOT NULL,
  "storyId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "narrative" TEXT NOT NULL,
  "choices" JSONB NOT NULL,
  "isEnding" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoryNode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoryNode_storyId_key_key" ON "StoryNode"("storyId", "key");

CREATE TABLE "StoryProgress" (
  "id" TEXT NOT NULL,
  "characterId" TEXT NOT NULL,
  "storyId" TEXT NOT NULL,
  "callerId" TEXT NOT NULL,
  "currentNodeKey" TEXT NOT NULL,
  "history" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'in_progress',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoryProgress_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoryProgress_storyId_callerId_key" ON "StoryProgress"("storyId", "callerId");

ALTER TABLE "CharacterCaller" ADD CONSTRAINT "CharacterCaller_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CharacterMemory" ADD CONSTRAINT "CharacterMemory_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CharacterMemory" ADD CONSTRAINT "CharacterMemory_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "CharacterCaller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Story" ADD CONSTRAINT "Story_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryNode" ADD CONSTRAINT "StoryNode_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryProgress" ADD CONSTRAINT "StoryProgress_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryProgress" ADD CONSTRAINT "StoryProgress_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryProgress" ADD CONSTRAINT "StoryProgress_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "CharacterCaller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

