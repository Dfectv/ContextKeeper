import { createHash } from "node:crypto";

import {
  Client,
  StreamableHTTPClientTransport
} from "@modelcontextprotocol/client";

import {
  formatMekoMemory,
  unwrapMekoResponse,
  normalizeMekoMatches
} from "./meko-core.mjs";

const DEFAULT_MCP_URL = "https://mcp.mekodata.ai/mcp";

export function mekoIsConfigured() {
  return Boolean(
    process.env.MEKO_API_KEY?.trim() &&
    process.env.MEKO_DATAPACK_ID?.trim()
  );
}

// Use the same conversation across app restarts so saved memories can be
// recalled in later sessions. Derived from the user's datapack ID.
function conversationIdFor(datapackId) {
  const hex = createHash("sha256")
    .update(`contextkeeper:${datapackId}`)
    .digest("hex");

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32)
  ].join("-");
}

async function callMekoTool(name, argumentsForTool) {
  if (!mekoIsConfigured()) {
    throw new Error("Meko is not configured on this server.");
  }

  const apiKey = process.env.MEKO_API_KEY.trim();
  const datapackId = process.env.MEKO_DATAPACK_ID.trim();
  const url = process.env.MEKO_MCP_URL?.trim() || DEFAULT_MCP_URL;

  const client = new Client({
    name: "contextkeeper-web",
    version: "1.1.0"
  });

  const transport = new StreamableHTTPClientTransport(new URL(url), {
    authProvider: {
      token: async () => apiKey
    }
  });

  try {
    await client.connect(transport);

    return await client.callTool({
      name,
      arguments: {
        ...argumentsForTool,
        conversation_id: conversationIdFor(datapackId),
        agent_id: "contextkeeper",
        datapack_id: datapackId
      }
    });
  } finally {
    await client.close();
  }
}

export async function addMekoMemory(memory) {
  const text = formatMekoMemory(memory);
  const response = await callMekoTool("memory_add", { text });
  const data = unwrapMekoResponse(response);

  if (!Array.isArray(data.results) || !data.results.length) {
    throw new Error("Meko did not confirm that the memory was stored.");
  }

  return {
    id: String(data.results[0].id || ""),
    text: String(data.results[0].memory || text)
  };
}

export async function searchMekoMemories(query) {
  if (typeof query !== "string" || !query.trim()) {
    throw new Error("Enter a question to search your Meko memories.");
  }

  const response = await callMekoTool("memory_search", {
    query: query.trim().slice(0, 180),
    limit: 10
  });

  return normalizeMekoMatches(response, query);
}
