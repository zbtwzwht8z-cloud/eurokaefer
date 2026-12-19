// MCP server (Streamable HTTP, stateless) so Claude can search the offers.
// Add https://eurokaefer.vercel.app/mcp in Claude as a custom connector.
// Public and read-only: it exposes nothing the website doesn't.

import { callTool, TOOLS } from '@/lib/mcp-tools';

export const maxDuration = 30;

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id',
};
const INSTRUCTIONS = 'Eurokäfer finds rental vans and cars that companies need moved between European cities. You drive one there, usually for €1 plus fuel. Start with find_trips. Always mention fuel, pickup dates and how far the pickup is from home, and give the link. Offers go fast, so never promise one is still free.';

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Obj = Record<string, unknown>;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const error = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

async function answer(m: Message, site: string) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
  const params = isObj(m.params) ? m.params : {};
  switch (m.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '');
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'eurokaefer', title: 'Eurokäfer', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const result = await callTool(String(params.name ?? ''), isObj(params.arguments) ? params.arguments : {}, site);
      return result ? ok(result) : error(m.id, -32602, `Unknown tool: ${String(params.name)}`);
    }
    default: return error(m.id, -32601, `Method not found: ${m.method}`);
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return json(error(null, -32700, 'Parse error'), 400); }
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as unknown[];
  if (!messages.length || messages.length > 20 || !messages.every(isObj)) return json(error(null, -32600, 'Invalid request'), 400);

  const site = new URL(req.url).origin;
  const replies = await Promise.all(
    (messages as Message[]).filter(m => m.method && m.id !== undefined && m.id !== null).map(m => answer(m, site)),
  );
  // Only notifications or responses: nothing to say back.
  if (!replies.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? replies : replies[0]);
}

// No server-initiated stream and no sessions to delete.
export const GET = () => new Response('This is a connector address for Claude. Add it in Claude under Settings, Connectors.', { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } });
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
