import WebSocket, { WebSocketServer } from "ws";
import { prisma } from "./db.js";
import { executeTool, toolDefinitions } from "./tools.js";
import type { TranscriptEntry } from "./types.js";

export function attachMediaServer(server: import("node:http").Server) {
  const wss = new WebSocketServer({ server, path: "/twilio/media" });
  wss.on("connection", (twilioWs) => {
    let streamSid = "";
    let callSid = "";
    let callerPhone = "";
    let callDbId: string | undefined;
    const transcript: TranscriptEntry[] = [];

    const openAiUrl = `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(process.env.OPENAI_REALTIME_MODEL ?? "gpt-4o-mini-realtime-preview")}`;
    const openAiWs = new WebSocket(openAiUrl, { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "OpenAI-Beta": "realtime=v1" } });

    openAiWs.on("open", async () => {
      const config = await prisma.agentConfig.findUnique({ where: { id: "default" } }).catch(() => null);
      const instructions = `${config?.instructions ?? "You are a professional, friendly 24/7 phone receptionist."}\nCurrent caller phone: ${callerPhone || "unknown"}. Use concise natural language, clarify unclear requests, and never claim an action succeeded before a tool result confirms it. Before irreversible actions, repeat the exact details and obtain explicit confirmation.`;
      openAiWs.send(JSON.stringify({ type: "session.update", session: { modalities: ["text", "audio"], instructions, voice: config?.voice ?? "alloy", input_audio_format: "g711_ulaw", output_audio_format: "g711_ulaw", input_audio_transcription: { model: "whisper-1" }, turn_detection: { type: "server_vad", threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: 500 } } }));
      openAiWs.send(JSON.stringify({ type: "response.create", response: { instructions: config?.greeting ?? "Thank the caller and ask how you can help." } }));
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
          const result = await executeTool(event.name, args, callDbId, callSid);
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
      openAiWs.send(JSON.stringify({ type: "session.update", tools: toolDefinitions, tool_choice: "auto" }));
    });

    twilioWs.on("message", async (raw) => {
      let msg: any;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (msg.event === "start") {
        streamSid = msg.start.streamSid;
        callSid = msg.start.callSid;
        callerPhone = msg.start.customParameters?.callerPhone || msg.start.calling?.from || "";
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
      await prisma.call.update({ where: { id: callDbId }, data: { status: "completed", endedAt: new Date(), summary, intent, unresolved, transcript: transcript as any } }).catch(() => undefined);
    });
  });
}


