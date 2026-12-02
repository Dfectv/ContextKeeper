import {
  Client,
  StreamableHTTPClientTransport
} from "@modelcontextprotocol/client";

const apiKey = process.env.MEKO_API_KEY?.trim();
const serverUrl =
  process.env.MEKO_MCP_URL?.trim() ||
  "https://mcp.mekodata.ai/mcp";

if (!apiKey) {
  console.error("MEKO_API_KEY is missing.");
  process.exit(1);
}

const client = new Client(
  {
    name: "contextkeeper",
    version: "1.0.0"
  },
  {
    versionNegotiation: {
      mode: "auto"
    }
  }
);

const transport = new StreamableHTTPClientTransport(
  new URL(serverUrl),
  {
    authProvider: {
      token: async () => apiKey
    },
    requestInit: {
      headers: {
        "User-Agent": "ContextKeeper/1.0"
      }
    }
  }
);

try {
  console.log("Connecting to Meko MCP...");

  await client.connect(transport);

  console.log("Meko MCP connection successful.");

  const tools = [];
  let cursor;

  do {
    const response = await client.listTools(
      cursor ? { cursor } : undefined
    );

    tools.push(...response.tools);
    cursor = response.nextCursor;
  } while (cursor);

  console.log(`Available tools: ${tools.length}`);

  const requiredTools = [
    "datapack_list",
    "memory_add",
    "memory_search",
    "memory_get_all"
  ];

  for (const name of requiredTools) {
    const tool = tools.find(item => item.name === name);

    if (!tool) {
      console.log(`${name}: NOT AVAILABLE`);
      continue;
    }

    console.log(`\n${name}: AVAILABLE`);

    console.log(
      "Required arguments:",
      tool.inputSchema?.required || []
    );

    console.log(
      "Supported arguments:",
      Object.keys(tool.inputSchema?.properties || {})
    );
  }
} catch (error) {
  console.error("Meko MCP connection failed.");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
