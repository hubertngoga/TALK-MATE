
const GOOGLE_REDIRECT_URI =
  "https://talk-mate.hubertngoga6.workers.dev/auth/google/callback";

const SESSION_DAYS = 7;

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers });
}

function randomToken(bytes = 32) {
  const array = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...array))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function hashToken(token) {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const item = cookies.split(";").map(v => v.trim())
    .find(v => v.startsWith(name + "="));
  return item ? item.slice(name.length + 1) : null;
}

function cookie(name, value, maxAge, path = "/") {
  return `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=${path}; Max-Age=${maxAge}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // DATABASE HEALTH
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).all();

        return json({
          status: "ok",
          database: "connected",
          tables: result.results.map(row => row.name)
        });
      } catch {
        return json({
          status: "error",
          database: "not_connected"
        }, 500);
      }
    }

    // NORMAL REGISTRATION
    if (url.pathname === "/api/register" && request.method === "POST") {
      try {
        const body = await request.json();
        const fullName = String(body.full_name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const country = String(body.country || "").trim();
        const englishLevel = String(body.english_level || "").trim();
        const allowedLevels = ["Beginner", "Intermediate", "Advanced"];

        if (fullName.length < 2 || fullName.length > 80)
          return json({ error: "Enter a name between 2 and 80 characters." }, 400);

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
          return json({ error: "Enter a valid email address." }, 400);

        if (password.length < 10 || password.length > 128)
          return json({ error: "Password must be between 10 and 128 characters." }, 400);

        if (!country || country.length > 80)
          return json({ error: "Enter your country." }, 400);

        if (!allowedLevels.includes(englishLevel))
          return json({ error: "Choose a valid English level." }, 400);

        const existing = await env.DB.prepare(
          "SELECT id FROM users WHERE email = ? LIMIT 1"
        ).bind(email).first();

        if (existing)
          return json({ error: "An account with this email already exists." }, 409);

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

        const toBase64 = bytes =>
          btoa(String.fromCharCode(...new Uint8Array(bytes)));

        const passwordHash =
          "pbkdf2$310000$" + toBase64(salt) + "$" + toBase64(derivedBits);

        const userId = crypto.randomUUID();

        await env.DB.prepare(
          `INSERT INTO users
          (id, full_name, email, password_hash, country, english_level)
          VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(
          userId, fullName, email, passwordHash, country, englishLevel
        ).run();

        return json({
          status: "created",
          user: {
            id: userId,
            full_name: fullName,
            email,
            country,
            english_level: englishLevel
          }
        }, 201);

      } catch {
        return json({ error: "Could not create the account. Please try again." }, 500);
      }
    }

    // START GOOGLE LOGIN
    if (url.pathname === "/auth/google" && request.method === "GET") {
      try {
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
          return json({ error: "Google login is not configured." }, 500);

        const state = randomToken();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        await env.DB.prepare(
          "INSERT INTO oauth_states (state, expires_at) VALUES (?, ?)"
        ).bind(state, expiresAt).run();

        const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");

        googleUrl.search = new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          redirect_uri: GOOGLE_REDIRECT_URI,
          response_type: "code",
          scope: "openid email profile",
          state,
          prompt: "select_account"
        }).toString();

        return new Response(null, {
          status: 302,
          headers: {
            Location: googleUrl.toString(),
            "Set-Cookie": cookie("talkmate_oauth_state", state, 600, "/auth/google")
          }
        });
      } catch {
        return json({ error: "Could not start Google login." }, 500);
      }
    }

    // GOOGLE CALLBACK
    if (url.pathname === "/auth/google/callback" && request.method === "GET") {
      try {
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const savedState = getCookie(request, "talkmate_oauth_state");

        const clearState = cookie("talkmate_oauth_state", "", 0, "/auth/google");

        if (!code || !state || !savedState || state !== savedState) {
          return json({ error: "Invalid Google login session. Please try again." }, 400, {
            "Set-Cookie": clearState
          });
        }

        const saved = await env.DB.prepare(
          "SELECT state FROM oauth_states WHERE state = ? AND expires_at > ?"
        ).bind(state, new Date().toISOString()).first();

        await env.DB.prepare(
          "DELETE FROM oauth_states WHERE state = ?"
        ).bind(state).run();

        if (!saved) {
          return json({ error: "Google login session expired. Please try again." }, 400, {
            "Set-Cookie": clearState
          });
        }

        // Exchange authorization code for Google tokens
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: env.GOOGLE_CLIENT_ID,
            client_secret: env.GOOGLE_CLIENT_SECRET,
            redirect_uri: GOOGLE_REDIRECT_URI,
            grant_type: "authorization_code"
          })
        });

        if (!tokenResponse.ok) {
          return json({ error: "Google authentication failed." }, 401, {
            "Set-Cookie": clearState
          });
        }

        const tokens = await tokenResponse.json();

        if (!tokens.access_token)
          return json({ error: "Google did not provide an access token." }, 401, {
            "Set-Cookie": clearState
          });

        // Get verified Google profile
        const profileResponse = await fetch(
          "https://www.googleapis.com/oauth2/v2/userinfo",
          {
            headers: { Authorization: `Bearer ${tokens.access_token}` }
          }
        );

        if (!profileResponse.ok)
          return json({ error: "Could not verify Google profile." }, 401, {
            "Set-Cookie": clearState
          });

        const profile = await profileResponse.json();

        const googleId = String(profile.id || "");
        const email = String(profile.email || "").trim().toLowerCase();
        const fullName = String(profile.name || "").trim();

        if (!googleId || !email || profile.verified_email !== true ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return json({ error: "Google email could not be verified." }, 401, {
            "Set-Cookie": clearState
          });
        }

        // Find existing account by Google ID or email
        let user = await env.DB.prepare(
          "SELECT id, full_name, email, google_id FROM users WHERE google_id = ? LIMIT 1"
        ).bind(googleId).first();

        if (!user) {
          user = await env.DB.prepare(
            "SELECT id, full_name, email, google_id FROM users WHERE email = ? LIMIT 1"
          ).bind(email).first();
        }

        if (user) {
          if (user.google_id && user.google_id !== googleId) {
            return json({ error: "This email is linked to another Google account." }, 409, {
              "Set-Cookie": clearState
            });
          }

          if (!user.google_id) {
            await env.DB.prepare(
              "UPDATE users SET google_id = ? WHERE id = ?"
            ).bind(googleId, user.id).run();
          }
        } else {
          // Google-only account: random unusable password hash
          const userId = crypto.randomUUID();
          const unusablePasswordHash = "google-only$" + randomToken(48);

          await env.DB.prepare(
            `INSERT INTO users
            (id, full_name, email, password_hash, google_id)
            VALUES (?, ?, ?, ?, ?)`
          ).bind(
            userId,
            fullName || "Talk Mate User",
            email,
            unusablePasswordHash,
            googleId
          ).run();

          user = {
            id: userId,
            full_name: fullName || "Talk Mate User",
            email,
            google_id: googleId
          };
        }

        // Create secure session
        const sessionToken = randomToken();
        const sessionId = await hashToken(sessionToken);
        const sessionExpiry = new Date(
          Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
        ).toISOString();

        await env.DB.prepare(
          "INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)"
        ).bind(sessionId, user.id, sessionExpiry).run();

        return new Response(null, {
          status: 302,
          headers: {
            Location: "/",
            "Set-Cookie": [
              cookie("talkmate_session", sessionToken, SESSION_DAYS * 86400),
              clearState
            ].join(", ")
          }
        });

      } catch {
        return json({ error: "Google login could not be completed. Please try again." }, 500, {
          "Set-Cookie": cookie("talkmate_oauth_state", "", 0, "/auth/google")
        });
      }
    }

    // CHECK CURRENT LOGIN
    if (url.pathname === "/api/me" && request.method === "GET") {
      try {
        const token = getCookie(request, "talkmate_session");
        if (!token) return json({ user: null }, 401);

        const sessionId = await hashToken(token);

        const result = await env.DB.prepare(
          `SELECT users.id, users.full_name, users.email,
          users.country, users.english_level
          FROM sessions
          JOIN users ON users.id = sessions.user_id
          WHERE sessions.id = ? AND sessions.expires_at > ?
          LIMIT 1`
        ).bind(sessionId, new Date().toISOString()).first();

        if (!result) return json({ user: null }, 401);

        return json({ user: result });
      } catch {
        return json({ error: "Could not check login." }, 500);
      }
    }

    // LOG OUT
    if (url.pathname === "/auth/logout" && request.method === "POST") {
      try {
        const token = getCookie(request, "talkmate_session");

        if (token) {
          const sessionId = await hashToken(token);
          await env.DB.prepare(
            "DELETE FROM sessions WHERE id = ?"
          ).bind(sessionId).run();
        }

        return json({ status: "logged_out" }, 200, {
          "Set-Cookie": cookie("talkmate_session", "", 0)
        });
      } catch {
        return json({ error: "Could not log out." }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
