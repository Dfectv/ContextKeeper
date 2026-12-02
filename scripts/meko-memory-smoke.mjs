import { randomUUID } from "node:crypto";

import {
  Client,
  StreamableHTTPClientTransport
} from "@modelcontextprotocol/client";

const apiKey = process.env.MEKO_API_KEY?.trim();
const datapackId = process.env.MEKO_DATAPACK_ID?.trim();

const serverUrl =
  process.env.MEKO_MCP_URL?.trim() ||
  "https://mcp.mekodata.ai/mcp";

const mode = process.argv[2] || "search";

const conversationId = randomUUID();
const agentId = "contextkeeper";

const testMemory =
  "The ContextKeeper demonstration app has a navy blue " +
  "background and a mint green accent color.";

const testQuestion =
  "What color is ContextKeeper's background?";

if (!apiKey || !datapackId) {
  console.error("Missing Meko API key or datapack ID.");
  process.exit(1);
}

if (!["add", "search"].includes(mode)) {
  console.error("Usage: node test-meko-memory.mjs add|search");
  process.exit(1);
}

const client = new Client({
  name: "contextkeeper",
  version: "1.0.0"
});

const transport = new StreamableHTTPClientTransport(
  new URL(serverUrl),
  {
    authProvider: {
      token: async () => apiKey
    }
  }
);

function decodeResult(result) {
  const content = result.content
    ?.filter(item => item.type === "text")
    .map(item => item.text)
    .join("\n");

  let payload = result.structuredContent;

  if (!payload && content) {
    try {
      payload = JSON.parse(content);
    } catch {
      payload = { message: content };
    }
  }

  if (
    result.isError ||
    payload?.error ||
    payload?.status === "error"
  ) {
    throw new Error(
      JSON.stringify(payload || "Meko tool returned an error.")
    );
  }

  return payload || {};
}

async function callMeko(name, args) {
  const result = await client.callTool({
    name,
    arguments: {
      ...args,
      conversation_id: conversationId,
      agent_id: agentId,
      datapack_id: datapackId
    }
  });

  return decodeResult(result);
}

try {
  console.log("Connecting to Meko...");

  await client.connect(transport);

  console.log("Connected successfully.");

  if (mode === "add") {
    console.log("\nSaving test memory...");

    const saved = await callMeko("memory_add", {
      text: testMemory
    });

    console.log("memory_add response:");
    console.log(JSON.stringify(saved, null, 2));
  }

  console.log("\nSearching for the test memory...");
  console.log(`Question: ${testQuestion}`);

  const result = await callMeko("memory_search", {
    query: testQuestion,
    limit: 3
  });

  console.log("\nmemory_search response:");
  console.log(JSON.stringify(result, null, 2).slice(0, 4000));
} catch (error) {
  console.error("\nMeko test failed:");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
