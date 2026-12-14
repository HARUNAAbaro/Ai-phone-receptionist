import WebSocket, { WebSocketServer } from "ws";
import { prisma } from "./db.js";
import { executeTool, toolDefinitions } from "./tools.js";
import { characterTools, executeCharacterTool, getCharacterContext, buildCharacterInstructions } from "./character.js";
import type { TranscriptEntry } from "./types.js";

export function attachMediaServer(server: import("node:http").Server) {
  const wss = new WebSocketServer({ server, path: "/twilio/media" });
  wss.on("connection", (twilioWs) => {
    let streamSid = "";
    let callSid = "";
    let callerPhone = "";
    let callDbId: string | undefined;
    let characterId: string | undefined;
    let callerId: string | undefined;
    let characterSlug = "mara-the-timekeeper";
    const transcript: TranscriptEntry[] = [];

    const openAiUrl = `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(process.env.OPENAI_REALTIME_MODEL ?? "gpt-4o-mini-realtime-preview")}`;
    const openAiWs = new WebSocket(openAiUrl, { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "OpenAI-Beta": "realtime=v1" } });

    openAiWs.on("open", async () => {
      let instructions = "You are Mara Vale, a fictional AI character. Clearly present yourself as an AI character and remain in your story world.";
      let greeting = "Hello. I'm Mara, an AI character who keeps odd little conversations with travelers after midnight. Who is calling?";
      let voice = "sage";
      if (callerPhone) {
        const context = await getCharacterContext(characterSlug, callerPhone).catch(() => null);
        if (context) {
          characterId = context.character.id;
          callerId = context.caller.id;
          instructions = buildCharacterInstructions(context);
          greeting = context.character.greeting;
          voice = context.character.voice;
        }
      }
      openAiWs.send(JSON.stringify({ type: "session.update", session: { modalities: ["text", "audio"], instructions, voice, input_audio_format: "g711_ulaw", output_audio_format: "g711_ulaw", input_audio_transcription: { model: "whisper-1" }, turn_detection: { type: "server_vad", threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: 500 } } }));
      openAiWs.send(JSON.stringify({ type: "response.create", response: { instructions: greeting } }));
    });

    openAiWs.on("message", async (data) => {
      let event: any;
      try { event = JSON.parse(data.toString()); } catch { return; }

      if (event.type === "conversation.item.input_audio_transcription.completed" && event.transcript) {
        transcript.push({ role: "caller", text: event.transcript, timestamp: new Date().toISOString() });
      }
      if (event.type === "response.audio_transcript.done" && event.transcript) {
        transcript.push({ role: "assistant", text: event.transcript, timestamp: new Date().toISOString() });
      }
      if (event.type === "response.audio.delta" && event.delta && twilioWs.readyState === WebSocket.OPEN) {
        twilioWs.send(JSON.stringify({ event: "media", streamSid, media: { payload: event.delta } }));
      }
      if (event.type === "response.function_call_arguments.done") {
        const callId = event.call_id;
        let args: unknown = {};
        try { args = JSON.parse(event.arguments); } catch { }
        try {
          let result: any;
          if (characterTools.some((tool) => tool.name === event.name) && characterId && callerId) {
            result = await executeCharacterTool(event.name, args, characterId, callerId);
          } else {
            result = await executeTool(event.name, args, callDbId, callSid);
          }
          await prisma.taskLog.create({ data: { callId: callDbId, toolName: event.name, input: args as object, output: result as object, success: true } }).catch(() => undefined);
          openAiWs.send(JSON.stringify({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(result) } }));
        } catch (error) {
          const output = JSON.stringify({ error: error instanceof Error ? error.message : "Tool execution failed" });
          openAiWs.send(JSON.stringify({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } }));
        }
        openAiWs.send(JSON.stringify({ type: "response.create" }));
      }
      if (event.type === "error") {
        console.error("OpenAI Realtime error:", event);
      }
    });

    openAiWs.on("open", () => {
      openAiWs.send(JSON.stringify({ type: "session.update", tools: [...characterTools, ...toolDefinitions], tool_choice: "auto" }));
    });

    twilioWs.on("message", async (raw) => {
      let msg: any;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (msg.event === "start") {
        streamSid = msg.start.streamSid;
        callSid = msg.start.callSid;
        callerPhone = msg.start.customParameters?.callerPhone || msg.start.calling?.from || callerPhone;
        characterSlug = msg.start.customParameters?.characterSlug || characterSlug;
        if (openAiWs.readyState === WebSocket.OPEN && callerPhone) {
          const context = await getCharacterContext(characterSlug, callerPhone).catch(() => null);
          if (context) {
            characterId = context.character.id;
            callerId = context.caller.id;
            openAiWs.send(JSON.stringify({ type: "session.update", session: { instructions: buildCharacterInstructions(context), voice: context.character.voice } }));
            openAiWs.send(JSON.stringify({ type: "response.create", response: { instructions: context.character.greeting } }));
          }
        }
        const existing = await prisma.call.findUnique({ where: { twilioCallSid: callSid } }).catch(() => null);
        if (existing) callDbId = existing.id;
      }
      if (msg.event === "media" && openAiWs.readyState === WebSocket.OPEN) {
        openAiWs.send(JSON.stringify({ type: "input_audio_buffer.append", audio: msg.media.payload }));
      }
      if (msg.event === "stop") {
        openAiWs.close();
      }
    });

    twilioWs.on("close", async () => {
      if (openAiWs.readyState === WebSocket.OPEN) openAiWs.close();
      if (!callDbId) return;
      const fullText = transcript.map(t => `${t.role}: ${t.text}`).join("\n");
      let summary = "Call completed.";
      let intent = "general inquiry";
      let unresolved: string | null = null;
      if (process.env.OPENAI_API_KEY) {
        try {
          const OpenAI = (await import("openai")).default;
          const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
          const completion = await ai.chat.completions.create({ model: "gpt-4o-mini", messages: [{ role: "system", content: "Return JSON: {intent:string,summary:string,unresolved:string|null}." }, { role: "user", content: fullText || "No transcript available." }], response_format: { type: "json_object" } });
          const parsed = JSON.parse(completion.choices[0]?.message?.content ?? "{}");
          intent = parsed.intent ?? intent; summary = parsed.summary ?? summary; unresolved = parsed.unresolved ?? null;
        } catch (error) { console.error("Post-call summary failed", error); }
      }
      if (characterId && callerId && fullText) {
        try {
          const OpenAI = (await import("openai")).default;
          const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
          const extraction = await ai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
              { role: "system", content: "Extract 0-3 durable, useful facts from the fictional character conversation. Return JSON {\"memories\":[{\"content\":\"...\",\"kind\":\"fact|preference|promise|event\",\"importance\":1-10}]}. Only store facts explicitly volunteered; never infer sensitive facts." },
              { role: "user", content: fullText }
            ],
            response_format: { type: "json_object" }
          });
          const parsed = JSON.parse(extraction.choices[0]?.message?.content ?? "{}");
          for (const item of (parsed.memories ?? []).slice(0, 3)) {
            await prisma.characterMemory.create({ data: { characterId, callerId, kind: item.kind ?? "fact", content: String(item.content).slice(0, 500), importance: Math.min(10, Math.max(1, Number(item.importance) || 5)) } }).catch(() => undefined);
          }
          const caller = await prisma.characterCaller.findUnique({ where: { id: callerId } });
          if (caller) {
            const score = Math.min(100, caller.relationshipScore + (transcript.length > 8 ? 5 : 2));
            const relationship = score >= 70 ? "trusted companion" : score >= 40 ? "friend" : score >= 15 ? "acquaintance" : "stranger";
            await prisma.characterCaller.update({ where: { id: callerId }, data: { relationshipScore: score, relationship, lastSeenAt: new Date() } });
          }
        } catch (error) { console.error("Character memory extraction failed", error); }
      }
      await prisma.call.update({ where: { id: callDbId }, data: { status: "completed", endedAt: new Date(), summary, intent, unresolved, transcript: transcript as any } }).catch(() => undefined);
    });
  });
}


