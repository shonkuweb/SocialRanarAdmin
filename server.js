const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 4100);
const R2_ACCOUNT_ID =
  process.env.R2_ACCOUNT_ID || "d098e896b8f7dc0403ad3a16f592dfe6";
const R2_ACCESS_KEY =
  process.env.R2_ACCESS_KEY_ID || "f95b6dce449f4bb721ce54aa3b2f4e2b";
const R2_SECRET_KEY =
  process.env.R2_SECRET_ACCESS_KEY ||
  "401cb76e46f0f908fcd78b5b2fbd75e92a4bbc1d26adbffbb3c37ef14fcc2ca1";
const R2_BUCKET = process.env.R2_BUCKET_NAME || "chf-media";
const R2_USERS_KEY = "db/users.json";
const R2_USERS_URL =
  process.env.R2_USERS_URL ||
  `https://pub-ce8688bc6c654bcfb99716f7c9373bcd.r2.dev/${R2_USERS_KEY}`;

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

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

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function hmacSha256(key, msg) {
  return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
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

function putLiveUsers(users) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(users), "utf8");
    const host = `${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const contentType = "application/json";
    const method = "PUT";
    const region = "auto";
    const service = "s3";

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const dateStamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
    const amzDate = `${dateStamp}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

    const payloadHash = sha256Hex(payload);
    const canonicalUri = `/${R2_BUCKET}/${R2_USERS_KEY}`;
    const canonicalHeaders =
      `content-type:${contentType}\n` +
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = `${method}\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

    const algorithm = "AWS4-HMAC-SHA256";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = `${algorithm}\n${amzDate}\n${credentialScope}\n${sha256Hex(canonicalRequest)}`;

    const kDate = hmacSha256(`AWS4${R2_SECRET_KEY}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = crypto
      .createHmac("sha256", kSigning)
      .update(stringToSign, "utf8")
      .digest("hex");

    const authorization = `${algorithm} Credential=${R2_ACCESS_KEY}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const req = https.request(
      {
        hostname: host,
        path: canonicalUri,
        method,
        headers: {
          "Content-Type": contentType,
          "Content-Length": payload.length,
          Host: host,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
          Authorization: authorization,
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve();
          } else {
            const msg = Buffer.concat(chunks).toString("utf8");
            reject(new Error(`R2 PUT failed (${res.statusCode}): ${msg}`));
          }
        });
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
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

  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (reqUrl.pathname === "/admin") {
    res.writeHead(308, { Location: "/admin/" });
    res.end();
    return;
  }

  const cleanPath = normalizePath(reqUrl.pathname);

  if (cleanPath === "/api/users/moderation" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const handle = String(body.handle || "").trim().toLowerCase();
      const action = String(body.action || "").trim().toLowerCase();
      if (!handle || !["suspend", "ban", "activate"].includes(action)) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Invalid handle or action" }));
        return;
      }

      const users = await fetchLiveUsers();
      const idx = users.findIndex(
        (u) => String(u.handle || "").trim().toLowerCase() === handle
      );
      if (idx < 0) {
        res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "User not found" }));
        return;
      }

      const target = { ...users[idx] };
      if (action === "suspend") {
        target.accountStatus = "suspended";
        target.suspendedUntil = Date.now() + FOURTEEN_DAYS_MS;
      } else if (action === "ban") {
        target.accountStatus = "banned";
        target.suspendedUntil = 0;
      } else {
        target.accountStatus = "active";
        target.suspendedUntil = 0;
      }
      users[idx] = target;

      await putLiveUsers(users);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ ok: true, user: target, users }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: err.message || "Moderation update failed" }));
    }
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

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
