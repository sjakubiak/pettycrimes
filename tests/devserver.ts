// Local preview server for UI checks: serves ./public and the real API handler with an
// in-memory store, a scripted brain and a fake case writer (no API key, no cost).
// Run: npx tsx tests/devserver.ts   then open http://localhost:8788
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { handleApi, type Env } from "../src/index";
import { MemoryStore } from "../src/store";
import { FakeBrain, fakeGeneratedCase, toolBody } from "./helpers";

const store = new MemoryStore();
const brain = new FakeBrain();
const lines = [
  "Detective, I was in the kitchen guarding the sprouts. Someone has to.",
  "Me? Steal? I can barely steal a glance at the Christmas pudding without Nana noticing.",
  "Honestly the only crime here is Jake's Christmas jumper.",
];
brain.reply = async function (system, context, history, message) {
  this.calls.push({ system, context, history, message });
  const dialogue = lines[this.calls.length % lines.length];
  const action: any = this.calls.length === 2 ? { type: "reveal_clue", clue_id: "gravy_drips" } : { type: "none" };
  return { reply: { dialogue, action }, usage: { input_tokens: 1, output_tokens: 1, cache_read_tokens: 0, cache_write_tokens: 0, calls: 1 } };
};
// The case writer calls fetch; answer it with the fake case.
globalThis.fetch = (async () => new Response(JSON.stringify(toolBody("create_case", fakeGeneratedCase("dave"))))) as any;

const env = { HOST_PIN: "4242", ANTHROPIC_API_KEY: "fake" } as Env;
const types: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const request = new Request(url, {
      method: req.method,
      headers: { "content-type": "application/json" },
      body: req.method === "GET" ? undefined : Buffer.concat(chunks),
    });
    const r = await handleApi(request, env, store, brain);
    res.writeHead(r.status, { "content-type": "application/json" });
    return res.end(await r.text());
  }
  const file = extname(url.pathname) ? url.pathname : "/index.html"; // SPA fallback
  try {
    const data = await readFile(join("public", file));
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(8788, () => console.log("preview on http://localhost:8788"));
