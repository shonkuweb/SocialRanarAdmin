const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 4100);
const R2_USERS_URL =
  process.env.R2_USERS_URL ||
  "https://pub-ce8688bc6c654bcfb99716f7c9373bcd.r2.dev/db/users.json";

const STATIC_FILES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/app.js": { file: "app.js", type: "application/javascript; charset=utf-8" },
};

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' https: data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join("; ")
  );
}

function fetchLiveUsers() {
  return new Promise((resolve, reject) => {
    const url = `${R2_USERS_URL}?t=${Date.now()}`;
    https
      .get(url, { headers: { "Cache-Control": "no-cache" } }, (upstream) => {
        if (upstream.statusCode && upstream.statusCode >= 400) {
          upstream.resume();
          reject(new Error(`Upstream HTTP ${upstream.statusCode}`));
          return;
        }
        const chunks = [];
        upstream.on("data", (chunk) => chunks.push(chunk));
        upstream.on("end", () => {
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            const parsed = JSON.parse(raw);
            resolve(Array.isArray(parsed) ? parsed : []);
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

function normalizePath(urlPath) {
  if (urlPath === "/admin") return "/admin/";
  if (urlPath.startsWith("/admin/")) {
    return urlPath.slice("/admin".length) || "/";
  }
  return urlPath;
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (reqUrl.pathname === "/admin") {
    res.writeHead(308, { Location: "/admin/" });
    res.end();
    return;
  }

  const cleanPath = normalizePath(reqUrl.pathname);

  if (cleanPath === "/api/users") {
    try {
      const users = await fetchLiveUsers();
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      });
      res.end(req.method === "HEAD" ? undefined : JSON.stringify(users));
    } catch (err) {
      res.writeHead(502, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(
        JSON.stringify({
          error: "Failed to load live users from R2",
          detail: err.message,
        })
      );
    }
    return;
  }

  const asset = STATIC_FILES[cleanPath];
  if (asset) {
    const filePath = path.join(__dirname, asset.file);
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Server Error");
        return;
      }
      res.writeHead(200, {
        "Content-Type": asset.type,
        "Cache-Control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : content);
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, () => {
  console.log(`SocialRanarAdmin listening on http://0.0.0.0:${PORT}/admin/`);
});
