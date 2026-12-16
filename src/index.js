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

    if (url.pathname === "/api/register" && request.method === "POST") {
      try {
        const body = await request.json();
        const fullName = String(body.full_name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const country = String(body.country || "").trim();
        const englishLevel = String(body.english_level || "").trim();
        const allowedLevels = ["Beginner", "Intermediate", "Advanced"];

        if (fullName.length < 2 || fullName.length > 80) {
          return Response.json({ error: "Enter a name between 2 and 80 characters." }, { status: 400 });
        }
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) {
          return Response.json({ error: "Enter a valid email address." }, { status: 400 });
        }
        if (password.length < 10 || password.length > 128) {
          return Response.json({ error: "Password must be between 10 and 128 characters." }, { status: 400 });
        }
        if (!country || country.length > 80) {
          return Response.json({ error: "Enter your country." }, { status: 400 });
        }
        if (!allowedLevels.includes(englishLevel)) {
          return Response.json({ error: "Choose a valid English level." }, { status: 400 });
        }

        const existing = await env.DB.prepare(
          "SELECT id FROM users WHERE email = ? LIMIT 1"
        ).bind(email).first();
        if (existing) {
          return Response.json({ error: "An account with this email already exists." }, { status: 409 });
        }

        const salt = crypto.getRandomValues(new Uint8Array(16));
        const encoder = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
          "raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]
        );
        const derivedBits = await crypto.subtle.deriveBits({
          name: "PBKDF2",
          salt,
          iterations: 310000,
          hash: "SHA-256"
        }, keyMaterial, 256);
        const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
        const passwordHash = "pbkdf2$310000$" + toBase64(salt) + "$" + toBase64(derivedBits);
        const userId = crypto.randomUUID();

        await env.DB.prepare(
          "INSERT INTO users (id, full_name, email, password_hash, country, english_level) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(userId, fullName, email, passwordHash, country, englishLevel).run();

        return Response.json({
          status: "created",
          user: { id: userId, full_name: fullName, email, country, english_level: englishLevel }
        }, { status: 201 });
      } catch (error) {
        return Response.json({ error: "Could not create the account. Please try again." }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
