const apiKey = process.env.MEKO_API_KEY?.trim();

if (!apiKey || !apiKey.startsWith("mko_tkn_")) {
  console.error("A valid MEKO_API_KEY was not found in the environment.");
  process.exitCode = 1;
} else {
  try {
    const response = await fetch(
      "https://api.mekodata.ai/api/v1/datapacks?limit=100&name=ContextKeeper",
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "User-Agent": "ContextKeeper/1.0",
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!response.ok) {
      throw new Error(`Meko authentication/request failed: HTTP ${response.status}`);
    }

    const result = await response.json();
    const datapack = result.data?.items?.find(
      item => item.datapack_name === "ContextKeeper"
    );

    if (!datapack) {
      throw new Error("The ContextKeeper datapack was not found.");
    }

    console.log("Meko authentication successful.");
    console.log(`Datapack: ${datapack.datapack_name}`);
    console.log(`Datapack ID: ${datapack.datapack_id}`);
    console.log(`Access: ${datapack.grant}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
