export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).all();

        return Response.json({
          status: "ok",
          database: "connected",
          tables: result.results.map((row) => row.name)
        });
      } catch (error) {
        return Response.json({
          status: "error",
          database: "not_connected",
          message: "Database query failed"
        }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
