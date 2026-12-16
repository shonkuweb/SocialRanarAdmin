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

function fetchR2Json(key, fallbackValue) {
  const baseUrl = `https://pub-ce8688bc6c654bcfb99716f7c9373bcd.r2.dev/${key}`;
  const url = `${baseUrl}?t=${Date.now()}`;
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "Cache-Control": "no-cache" } }, (upstream) => {
        if (upstream.statusCode === 404 && fallbackValue !== undefined) {
          upstream.resume();
          resolve(fallbackValue);
          return;
        }
        if (upstream.statusCode && upstream.statusCode >= 400) {
          upstream.resume();
          reject(new Error(`Upstream HTTP ${upstream.statusCode} for ${key}`));
          return;
        }
        const chunks = [];
        upstream.on("data", (chunk) => chunks.push(chunk));
        upstream.on("end", () => {
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            resolve(raw ? JSON.parse(raw) : fallbackValue);
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

async function fetchLiveUsers() {
  const parsed = await fetchR2Json(R2_USERS_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function buildUserAnalytics(targetUser, posts, reels, storiesMap, notifications) {
  const h = String(targetUser.handle || "").trim().toLowerCase();
  const eqHandle = (v) => String(v || "").trim().toLowerCase() === h;
  const listHasHandle = (arr) =>
    Array.isArray(arr) && arr.some((x) => eqHandle(x));

  const authoredPosts = posts.filter((p) => eqHandle(p.handle));
  const authoredReels = reels.filter((r) => eqHandle(r.handle));
  const userStories = Array.isArray(storiesMap[h]) ? storiesMap[h] : [];

  const textPostsCount = authoredPosts.filter((p) => !p.videoUrl && !(Array.isArray(p.imageUrls) && p.imageUrls.length)).length;
  const imagePostsCount = authoredPosts.filter((p) => !p.videoUrl && Array.isArray(p.imageUrls) && p.imageUrls.length > 0).length;
  const videoPostsCount = authoredPosts.filter((p) => Boolean(p.videoUrl)).length;

  let likesReceived = 0;
  let commentsReceived = 0;
  let repostsReceived = 0;
  for (const p of authoredPosts) {
    likesReceived += Number(p.likes) || 0;
    commentsReceived += Number(p.comments) || 0;
    repostsReceived += Number(p.reposts) || 0;
  }
  for (const r of authoredReels) {
    likesReceived += Number(r.likes) || 0;
    commentsReceived += Number(r.comments) || 0;
    repostsReceived += Number(r.reposts) || 0;
  }

  let likesGiven = 0;
  let repostsGiven = 0;
  let commentsGiven = 0;
  const categoryCounts = {};

  for (const p of posts) {
    const liked = listHasHandle(p.likedBy);
    const reposted = listHasHandle(p.repostedBy);
    if (liked) likesGiven += 1;
    if (reposted) repostsGiven += 1;
    if (Array.isArray(p.commentsList)) {
      for (const c of p.commentsList) {
        if (eqHandle(c.handle)) commentsGiven += 1;
      }
    }
    if (eqHandle(p.handle) || liked || reposted) {
      const cat = String(p.category || "General").trim() || "General";
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    }
  }
  for (const r of reels) {
    if (listHasHandle(r.likedBy)) likesGiven += 1;
    if (listHasHandle(r.repostedBy)) repostsGiven += 1;
    if (Array.isArray(r.commentsList)) {
      for (const c of r.commentsList) {
        if (eqHandle(c.handle)) commentsGiven += 1;
      }
    }
  }

  const actionsByUser = notifications.filter((n) => eqHandle(n.actorHandle));
  const interactionsToUser = notifications.filter((n) => eqHandle(n.recipientHandle));

  // 7-day timeline buckets (oldest -> today)
  const dayBuckets = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    dayBuckets.push({ date: key, label, created: 0, engaged: 0, received: 0 });
  }
  const bucketMap = Object.fromEntries(dayBuckets.map((b) => [b.date, b]));
  const toDayKey = (ts) => {
    const n = Number(ts);
    if (!n) return null;
    return new Date(n).toISOString().slice(0, 10);
  };

  for (const p of authoredPosts) {
    const k = toDayKey(p.createdAt);
    if (k && bucketMap[k]) bucketMap[k].created += 1;
  }
  for (const r of authoredReels) {
    const k = toDayKey(r.createdAt);
    if (k && bucketMap[k]) bucketMap[k].created += 1;
  }
  for (const s of userStories) {
    const k = toDayKey(s.createdAt);
    if (k && bucketMap[k]) bucketMap[k].created += 1;
  }
  for (const n of actionsByUser) {
    const k = toDayKey(n.createdAt);
    if (k && bucketMap[k]) bucketMap[k].engaged += 1;
  }
  for (const n of interactionsToUser) {
    const k = toDayKey(n.createdAt);
    if (k && bucketMap[k]) bucketMap[k].received += 1;
  }

  const actionBreakdown = {
    liked: actionsByUser.filter((n) => n.action === "liked").length,
    commented: actionsByUser.filter((n) => n.action === "commented").length,
    reposted: actionsByUser.filter((n) => n.action === "reposted").length,
    followed: actionsByUser.filter((n) => n.action === "followed" || n.action === "follow_request").length,
  };

  const recentFeed = [
    ...authoredPosts.map((p) => ({
      type: p.videoUrl ? "Video Post" : "Post",
      text: p.caption || "(Media post)",
      createdAt: Number(p.createdAt) || 0,
      meta: `${p.likes || 0} likes • ${p.comments || 0} comments`,
    })),
    ...actionsByUser.map((n) => ({
      type: `Action: ${n.action}`,
      text: `To ${n.recipientHandle}${n.preview ? ` — ${n.preview}` : ""}`,
      createdAt: Number(n.createdAt) || 0,
      meta: "Logged activity",
    })),
    ...interactionsToUser.map((n) => ({
      type: `Received: ${n.action}`,
      text: `From ${n.actorHandle}${n.preview ? ` — ${n.preview}` : ""}`,
      createdAt: Number(n.createdAt) || 0,
      meta: "Inbound interaction",
    })),
  ]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 25);

  return {
    user: targetUser,
    summary: {
      watchTimeSeconds: Number(targetUser.watchTimeSeconds) || 0,
      postsCount: authoredPosts.length,
      textPostsCount,
      imagePostsCount,
      videoPostsCount,
      reelsCount: authoredReels.length,
      storiesCount: userStories.length,
      likesReceived,
      commentsReceived,
      repostsReceived,
      likesGiven,
      commentsGiven,
      repostsGiven,
      followersCount: Math.max(
        Number.parseInt(targetUser.followers, 10) || 0,
        Array.isArray(targetUser.followerHandles) ? targetUser.followerHandles.length : 0
      ),
      followingCount: Math.max(
        Number(targetUser.following) || 0,
        Array.isArray(targetUser.followingHandles) ? targetUser.followingHandles.length : 0
      ),
      pendingRequestsCount: Array.isArray(targetUser.pendingFollowRequests)
        ? targetUser.pendingFollowRequests.length
        : 0,
    },
    timeline7d: dayBuckets,
    actionBreakdown,
    categoryAffinity: Object.entries(categoryCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    recentFeed,
  };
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

  if (cleanPath === "/api/users/activity") {
    try {
      const handle = String(reqUrl.searchParams.get("handle") || "").trim().toLowerCase();
      if (!handle) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Missing handle parameter" }));
        return;
      }

      const [users, posts, reels, storiesMap, notifications] = await Promise.all([
        fetchLiveUsers(),
        fetchR2Json("db/posts.json", []),
        fetchR2Json("db/reels.json", []),
        fetchR2Json("db/stories.json", {}),
        fetchR2Json("db/notifications.json", []),
      ]);

      const targetUser = users.find(
        (u) => String(u.handle || "").trim().toLowerCase() === handle
      );
      if (!targetUser) {
        res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "User not found" }));
        return;
      }

      const analytics = buildUserAnalytics(
        targetUser,
        Array.isArray(posts) ? posts : [],
        Array.isArray(reels) ? reels : [],
        storiesMap && typeof storiesMap === "object" ? storiesMap : {},
        Array.isArray(notifications) ? notifications : []
      );

      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      });
      res.end(req.method === "HEAD" ? undefined : JSON.stringify(analytics));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: err.message || "Failed to load user activity" }));
    }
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
