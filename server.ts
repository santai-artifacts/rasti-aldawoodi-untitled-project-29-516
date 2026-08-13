import Anthropic from "@anthropic-ai/sdk";

const publicDir = `${import.meta.dir}/public`;

const ai = new Anthropic({
  baseURL: process.env.SANTAI_AI_BASE_URL,
  apiKey: process.env.SANTAI_AI_TOKEN || "placeholder",
});

const SYSTEM_PROMPT =
  "You are a warm, sharp, concise assistant. Answer helpfully and directly. " +
  "Use Markdown when it aids clarity (lists, code blocks, bold). Keep replies " +
  "focused — no filler, no needless preamble.";

const MODEL = "anthropic-claude-bedrock4.5-haiku";

type ClientMessage = { role: "user" | "assistant"; content: string };

async function handleChat(req: Request): Promise<Response> {
  let body: { messages?: ClientMessage[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const messages = (body.messages || [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
    .slice(-20); // keep last 20 turns for context

  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return json({ error: "Expected a trailing user message." }, 400);
  }

  if (!process.env.SANTAI_AI_TOKEN) {
    return json(
      { error: "AI is not configured in this environment. The assistant becomes available once the app is running with the platform AI broker." },
      503,
    );
  }

  try {
    const msg = await ai.messages.create({
      model: MODEL,
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      messages,
    });
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return json({ reply: text || "…" });
  } catch (err) {
    console.error("AI error:", err);
    return json({ error: "The assistant hit an error. Please try again." }, 502);
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export default {
  port: process.env.PORT || 3000,
  async fetch(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);

    if (pathname === "/api/chat" && req.method === "POST") {
      return handleChat(req);
    }

    // Static files
    const rel = pathname === "/" ? "/index.html" : pathname;
    const file = Bun.file(`${publicDir}${rel}`);
    if (await file.exists()) {
      return new Response(file);
    }
    return new Response("Not found", { status: 404 });
  },
};
