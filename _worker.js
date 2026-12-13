const COOKIE_NAME = "temple_admin";
const SESSION_SECONDS = 60 * 60 * 8;

function responseJson(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return "";
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  return toBase64Url(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(value)
      )
    )
  );
}

async function makeSession(secret) {
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
      })
    )
  );

  return `${payload}.${await sign(payload, secret)}`;
}

async function isAdmin(request, secret) {
  if (!secret) return false;

  const token = getCookie(request, COOKIE_NAME);
  const dot = token.indexOf(".");
  if (dot < 1) return false;

  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);

  if (!signature || signature !== await sign(payload, secret)) {
    return false;
  }

  try {
    const data = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload))
    );

    return Number.isFinite(data.exp) &&
      data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function cookieHeader(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function validHttpUrl(value) {
  if (!value) return true;

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store" }
      });
    }

    try {
      if (
        url.pathname === "/api/admin/login" &&
        request.method === "POST"
      ) {
        if (!env.ADMIN_PASSWORD) {
          return responseJson(
            { error: "Le mot de passe administrateur n’est pas configuré." },
            503
          );
        }

        const body = await request.json();

        if (
          typeof body.password !== "string" ||
          body.password !== env.ADMIN_PASSWORD
        ) {
          return responseJson(
            { error: "Mot de passe incorrect." },
            401
          );
        }

        const token = await makeSession(env.ADMIN_PASSWORD);

        return responseJson(
          { authenticated: true },
          200,
          { "Set-Cookie": cookieHeader(token, SESSION_SECONDS) }
        );
      }

      if (
        url.pathname === "/api/admin/logout" &&
        request.method === "POST"
      ) {
        return responseJson(
          { authenticated: false },
          200,
          { "Set-Cookie": cookieHeader("", 0) }
        );
      }

      if (
        url.pathname === "/api/admin/session" &&
        request.method === "GET"
      ) {
        return responseJson({
          authenticated: await isAdmin(
            request,
            env.ADMIN_PASSWORD
          )
        });
      }

      if (
        url.pathname === "/api/works" &&
        request.method === "GET"
      ) {
        const result = await env.DB.prepare(
          "SELECT id, title, category, cover_url, video_url, pages_json, created_at FROM works ORDER BY id DESC"
        ).all();

        const works = result.results.map(work => {
          let pages = [];

          try {
            pages = JSON.parse(work.pages_json || "[]");
          } catch {
            pages = [];
          }

          return {
            ...work,
            pages_json: Array.isArray(pages) ? pages : []
          };
        });

        return responseJson(works);
      }

      if (
        url.pathname === "/api/works" &&
        request.method === "POST"
      ) {
        if (!await isAdmin(request, env.ADMIN_PASSWORD)) {
          return responseJson(
            { error: "Connexion administrateur requise." },
            401
          );
        }

        const body = await request.json();

        const title = typeof body.title === "string"
          ? body.title.trim()
          : "";

        const type = body.type === "anime"
          ? "Anime"
          : body.type === "webtoon"
            ? "Webtoon"
            : "";

        const cover = typeof body.cover === "string"
          ? body.cover.trim()
          : "";

        const video = typeof body.video === "string"
          ? body.video.trim()
          : "";

        const pages = Array.isArray(body.pages)
          ? body.pages
              .filter(x => typeof x === "string" && x.trim())
              .map(x => x.trim())
          : [];

        if (!title || title.length > 100 || !type) {
          return responseJson(
            { error: "Titre ou type de contenu invalide." },
            400
          );
        }

        if (
          !validHttpUrl(cover) ||
          (type === "Anime" && !validHttpUrl(video)) ||
          pages.some(page => !validHttpUrl(page))
        ) {
          return responseJson(
            { error: "Les adresses doivent être des URL HTTP ou HTTPS valides." },
            400
          );
        }

        if (type === "Anime" && !video) {
          return responseJson(
            { error: "Ajoute une URL directe de vidéo." },
            400
          );
        }

        if (type === "Webtoon" && (!pages.length || pages.length > 300)) {
          return responseJson(
            { error: "Ajoute entre 1 et 300 URL d’images." },
            400
          );
        }

        const result = await env.DB.prepare(
          "INSERT INTO works (title, synopsis, category, cover_url, status, video_url, pages_json) VALUES (?, '', ?, ?, 'En cours', ?, ?)"
        ).bind(
          title,
          type,
          cover,
          type === "Anime" ? video : "",
          JSON.stringify(type === "Webtoon" ? pages : [])
        ).run();

        return responseJson(
          { success: true, id: result.meta.last_row_id },
          201
        );
      }

      const deleteMatch = url.pathname.match(
        /^\/api\/works\/(\d+)$/
      );

      if (
        deleteMatch &&
        request.method === "DELETE"
      ) {
        if (!await isAdmin(request, env.ADMIN_PASSWORD)) {
          return responseJson(
            { error: "Connexion administrateur requise." },
            401
          );
        }

        const result = await env.DB.prepare(
          "DELETE FROM works WHERE id = ?"
        ).bind(Number(deleteMatch[1])).run();

        if (!result.meta.changes) {
          return responseJson(
            { error: "Contenu introuvable." },
            404
          );
        }

        return responseJson({ success: true });
      }

      const chapterMatch = url.pathname.match(
        /^\/api\/works\/(\d+)\/chapters$/
      );

      if (
        chapterMatch &&
        request.method === "POST"
      ) {
        if (!await isAdmin(request, env.ADMIN_PASSWORD)) {
          return responseJson(
            { error: "Connexion administrateur requise." },
            401
          );
        }

        const workId = Number(chapterMatch[1]);
        const body = await request.json();

        const chapterNumber = Number(body.chapter_number);
        const title = typeof body.title === "string"
          ? body.title.trim()
          : "";

        const pages = Array.isArray(body.pages)
          ? body.pages
              .filter(page => typeof page === "string" && page.trim())
              .map(page => page.trim())
          : [];

        if (
          !Number.isInteger(chapterNumber) ||
          chapterNumber < 1 ||
          !title ||
          title.length > 100 ||
          pages.length < 1 ||
          pages.length > 300
        ) {
          return responseJson(
            { error: "Informations du chapitre invalides." },
            400
          );
        }

        if (pages.some(page => !validHttpUrl(page))) {
          return responseJson(
            { error: "Les pages doivent être des URL HTTP ou HTTPS valides." },
            400
          );
        }

        const work = await env.DB.prepare(
          "SELECT id FROM works WHERE id = ? AND category = 'Webtoon'"
        ).bind(workId).first();

        if (!work) {
          return responseJson(
            { error: "Webtoon introuvable." },
            404
          );
        }

        const result = await env.DB.prepare(
          "INSERT INTO chapters (work_id, chapter_number, title, content_url, pages_json) VALUES (?, ?, ?, '', ?)"
        ).bind(
          workId,
          chapterNumber,
          title,
          JSON.stringify(pages)
        ).run();

        return responseJson(
          { success: true, id: result.meta.last_row_id },
          201
        );
    }
            

      if (
        chapterMatch &&
        request.method === "GET"
      ) {
        const result = await env.DB.prepare(
          "SELECT id, work_id, chapter_number, title, content_url, pages_json, created_at FROM chapters WHERE work_id = ? ORDER BY chapter_number ASC"
        ).bind(Number(chapterMatch[1])).all();

        return responseJson(result.results);
      }

      return env.ASSETS.fetch(request);

    } catch (error) {
      return responseJson(
        { error: "Erreur interne du serveur." },
        500
      );
    }
  }
};
