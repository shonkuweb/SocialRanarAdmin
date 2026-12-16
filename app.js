const tableView = document.getElementById("table-view");
const userView = document.getElementById("user-view");
const tbody = document.getElementById("users-tbody");
const statusEl = document.getElementById("status");

const backToUsersBtn = document.getElementById("back-to-users-btn");
const detailManageBtn = document.getElementById("detail-manage-btn");
const detailStatusEl = document.getElementById("detail-status");
const detailHeaderEl = document.getElementById("detail-header");
const detailAvatarEl = document.getElementById("detail-avatar");
const detailNameEl = document.getElementById("detail-name");
const detailStatusBadgeEl = document.getElementById("detail-status-badge");
const detailPrivacyBadgeEl = document.getElementById("detail-privacy-badge");
const detailHandleEl = document.getElementById("detail-handle");
const detailBioEl = document.getElementById("detail-bio");
const detailKpisEl = document.getElementById("detail-kpis");
const detailChartsEl = document.getElementById("detail-charts");
const detailLowerEl = document.getElementById("detail-lower");
const chartTimelineEl = document.getElementById("chart-timeline");
const chartNetworkEl = document.getElementById("chart-network");
const chartEngagementEl = document.getElementById("chart-engagement");
const chartCategoriesEl = document.getElementById("chart-categories");
const detailProfileMetaEl = document.getElementById("detail-profile-meta");
const detailActivityFeedEl = document.getElementById("detail-activity-feed");

const modDialog = document.getElementById("moderation-dialog");
const modCloseBtn = document.getElementById("mod-close-btn");
const modUserSummary = document.getElementById("mod-user-summary");
const modCurrentStatus = document.getElementById("mod-current-status");
const modError = document.getElementById("mod-error");
const modSuspendBtn = document.getElementById("mod-suspend-btn");
const modBanBtn = document.getElementById("mod-ban-btn");
const modActivateBtn = document.getElementById("mod-activate-btn");

const BASE_API = window.location.pathname.endsWith("/admin")
  ? "./admin/api/users"
  : "./api/users";
const MODERATION_API = `${BASE_API}/moderation`;
const ACTIVITY_API = `${BASE_API}/activity`;

const SVG_NS = "http://www.w3.org/2000/svg";

let selectedModUser = null;
let currentDetailUser = null;
let activeHandle = getHandleFromUrl();

function getHandleFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("user") || "";
}

function formatWatchTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  if (total < 60) return `${total}s`;
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function getEffectiveStatus(user) {
  const raw = String(user.accountStatus || "active").toLowerCase();
  if (raw === "banned") return "banned";
  if (raw === "suspended") {
    const until = Number(user.suspendedUntil) || 0;
    if (Date.now() < until) return "suspended";
  }
  return "active";
}

function formatStatusLabel(user) {
  const st = getEffectiveStatus(user);
  if (st === "banned") return "Permanently Banned";
  if (st === "suspended") {
    const until = Number(user.suspendedUntil) || 0;
    const daysLeft = Math.max(
      1,
      Math.ceil((until - Date.now()) / (24 * 60 * 60 * 1000))
    );
    return `Suspended (${daysLeft}d left, until ${new Date(until).toLocaleDateString()})`;
  }
  return "Active";
}

function getFollowersCount(user) {
  const numeric = Number.parseInt(user.followers, 10) || 0;
  const arrLen = Array.isArray(user.followerHandles)
    ? user.followerHandles.length
    : 0;
  return Math.max(numeric, arrLen);
}

function getFollowingCount(user) {
  const numeric = Number(user.following) || 0;
  const arrLen = Array.isArray(user.followingHandles)
    ? user.followingHandles.length
    : 0;
  return Math.max(numeric, arrLen);
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderTimelineChart(buckets) {
  chartTimelineEl.replaceChildren();
  const width = 520;
  const height = 210;
  const padLeft = 32;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...buckets.flatMap((b) => [b.created, b.engaged, b.received])
  );

  const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}` });

  for (let i = 0; i <= 4; i++) {
    const y = padTop + (innerH * i) / 4;
    const val = Math.round(maxVal * (1 - i / 4));
    svg.appendChild(
      svgEl("line", {
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
        stroke: "#242b3d",
        "stroke-width": 1,
      })
    );
    const label = svgEl("text", {
      x: padLeft - 6,
      y: y + 4,
      fill: "#8f9bb3",
      "font-size": 10,
      "text-anchor": "end",
    });
    label.textContent = String(val);
    svg.appendChild(label);
  }

  const groupW = innerW / Math.max(1, buckets.length);
  const barW = Math.min(12, Math.max(6, (groupW - 14) / 3));

  buckets.forEach((b, idx) => {
    const gx = padLeft + idx * groupW + groupW / 2;
    const series = [
      { val: b.created, color: "#f65089", offset: -barW * 1.6 },
      { val: b.engaged, color: "#38bdf8", offset: -barW * 0.5 },
      { val: b.received, color: "#34d399", offset: barW * 0.6 },
    ];

    for (const s of series) {
      const h = (s.val / maxVal) * innerH;
      const y = padTop + innerH - h;
      const rect = svgEl("rect", {
        x: gx + s.offset,
        y,
        width: barW,
        height: Math.max(h, s.val > 0 ? 3 : 0),
        rx: 3,
        fill: s.color,
      });
      const title = svgEl("title");
      title.textContent = `${b.label}: ${s.val}`;
      rect.appendChild(title);
      svg.appendChild(rect);
    }

    const dayText = svgEl("text", {
      x: gx,
      y: height - 10,
      fill: "#8f9bb3",
      "font-size": 10,
      "text-anchor": "middle",
    });
    dayText.textContent = b.label;
    svg.appendChild(dayText);
  });

  chartTimelineEl.appendChild(svg);
}

function renderNetworkDonut(summary) {
  chartNetworkEl.replaceChildren();
  const items = [
    { label: "Followers", value: summary.followersCount, color: "#f65089" },
    { label: "Following", value: summary.followingCount, color: "#38bdf8" },
    { label: "Pending Requests", value: summary.pendingRequestsCount, color: "#fbbf24" },
  ];
  const total = items.reduce((acc, it) => acc + it.value, 0);

  const wrap = document.createElement("div");
  wrap.className = "donut-wrap";

  const size = 156;
  const r = 56;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;

  const svg = svgEl("svg", {
    viewBox: `0 0 ${size} ${size}`,
    style: "width: 156px; height: 156px; flex-shrink: 0;",
  });

  svg.appendChild(
    svgEl("circle", {
      cx,
      cy,
      r,
      fill: "none",
      stroke: "#1d2333",
      "stroke-width": 18,
    })
  );

  if (total > 0) {
    let offset = 0;
    for (const item of items) {
      if (item.value <= 0) continue;
      const dash = (item.value / total) * circumference;
      const seg = svgEl("circle", {
        cx,
        cy,
        r,
        fill: "none",
        stroke: item.color,
        "stroke-width": 18,
        "stroke-dasharray": `${dash} ${circumference - dash}`,
        "stroke-dashoffset": -offset,
        transform: `rotate(-90 ${cx} ${cy})`,
      });
      svg.appendChild(seg);
      offset += dash;
    }
  }

  const centerNum = svgEl("text", {
    x: cx,
    y: cy + 4,
    fill: "#f3f5f9",
    "font-size": 20,
    "font-weight": 800,
    "text-anchor": "middle",
  });
  centerNum.textContent = String(total);
  svg.appendChild(centerNum);

  const centerSub = svgEl("text", {
    x: cx,
    y: cy + 19,
    fill: "#8f9bb3",
    "font-size": 10,
    "text-anchor": "middle",
  });
  centerSub.textContent = "Connections";
  svg.appendChild(centerSub);

  const legend = document.createElement("div");
  legend.className = "donut-legend";
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "donut-row";
    const dot = document.createElement("i");
    dot.className = "dot";
    dot.style.background = item.color;
    const text = document.createElement("span");
    text.textContent = `${item.label}: ${item.value}`;
    row.append(dot, text);
    legend.appendChild(row);
  }

  wrap.append(svg, legend);
  chartNetworkEl.appendChild(wrap);
}

function renderBarList(container, items, emptyText) {
  container.replaceChildren();
  if (!items.length) {
    const p = document.createElement("p");
    p.className = "empty-note";
    p.textContent = emptyText;
    container.appendChild(p);
    return;
  }
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const list = document.createElement("div");
  list.className = "bar-list";

  for (const item of items) {
    const wrap = document.createElement("div");
    const head = document.createElement("div");
    head.className = "bar-item-head";
    const lbl = document.createElement("span");
    lbl.textContent = item.label;
    const val = document.createElement("strong");
    val.textContent = String(item.value);
    head.append(lbl, val);

    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${Math.round((item.value / maxVal) * 100)}%`;
    fill.style.background = item.color;
    track.appendChild(fill);

    wrap.append(head, track);
    list.appendChild(wrap);
  }
  container.appendChild(list);
}

function renderUserAnalytics(data) {
  const { user, summary, timeline7d, actionBreakdown, categoryAffinity, recentFeed } =
    data;
  currentDetailUser = user;
  const st = getEffectiveStatus(user);

  detailAvatarEl.textContent =
    user.initials || (user.name || user.handle || "U").slice(0, 2).toUpperCase();
  detailNameEl.textContent = user.name || user.handle || "Unnamed";
  detailHandleEl.textContent = user.handle || "";
  detailBioEl.textContent = user.bio || "No bio added";
  detailPrivacyBadgeEl.textContent = user.isPrivate ? "Private Account" : "Public Account";

  if (st === "active") {
    detailStatusBadgeEl.hidden = true;
  } else {
    detailStatusBadgeEl.hidden = false;
    detailStatusBadgeEl.className = `status-badge ${st}`;
    detailStatusBadgeEl.textContent =
      st === "banned" ? "Permanently Banned" : "Suspended 14d";
  }

  detailKpisEl.replaceChildren();
  const kpis = [
    ["Watch Time", formatWatchTime(summary.watchTimeSeconds), "Live app usage"],
    ["Posts & Reels", String(summary.postsCount + summary.reelsCount), `${summary.postsCount} posts • ${summary.reelsCount} reels`],
    ["Active Stories", String(summary.storiesCount), "Last 24 hours"],
    [
      "Received",
      String(summary.likesReceived + summary.commentsReceived + summary.repostsReceived),
      `${summary.likesReceived} likes • ${summary.commentsReceived} comments`,
    ],
    [
      "Given",
      String(summary.likesGiven + summary.commentsGiven + summary.repostsGiven),
      `${summary.likesGiven} likes • ${summary.repostsGiven} reshares`,
    ],
    ["Followers / Following", `${summary.followersCount} / ${summary.followingCount}`, `${summary.pendingRequestsCount} pending`],
  ];
  for (const [label, value, sub] of kpis) {
    const card = document.createElement("div");
    card.className = "kpi-card";
    const l = document.createElement("div");
    l.className = "kpi-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "kpi-value";
    v.textContent = value;
    const s = document.createElement("div");
    s.className = "kpi-sub";
    s.textContent = sub;
    card.append(l, v, s);
    detailKpisEl.appendChild(card);
  }

  renderTimelineChart(timeline7d);
  renderNetworkDonut(summary);
  renderBarList(
    chartEngagementEl,
    [
      { label: "Text Posts", value: summary.textPostsCount, color: "#38bdf8" },
      { label: "Image Posts", value: summary.imagePostsCount, color: "#818cf8" },
      { label: "Video Posts / Reels", value: summary.videoPostsCount + summary.reelsCount, color: "#f65089" },
      { label: "Likes Received", value: summary.likesReceived, color: "#f43f5e" },
      { label: "Comments Received", value: summary.commentsReceived, color: "#34d399" },
      { label: "Reshares Received", value: summary.repostsReceived, color: "#fbbf24" },
      { label: "Likes Given", value: summary.likesGiven, color: "#fb7185" },
      { label: "Comments Given", value: summary.commentsGiven, color: "#2dd4bf" },
    ],
    "No engagement data logged yet."
  );

  const actionAndCategoryBars = [
    { label: "Likes Logged (7d)", value: actionBreakdown.liked, color: "#f65089" },
    { label: "Comments Logged (7d)", value: actionBreakdown.commented, color: "#34d399" },
    { label: "Reshares Logged (7d)", value: actionBreakdown.reposted, color: "#fbbf24" },
    { label: "Follows Logged (7d)", value: actionBreakdown.followed, color: "#38bdf8" },
    ...categoryAffinity.map((c) => ({
      label: `Category: ${c.name}`,
      value: c.count,
      color: "#a78bfa",
    })),
  ];
  renderBarList(
    chartCategoriesEl,
    actionAndCategoryBars,
    "No logged actions or category activity yet."
  );

  detailProfileMetaEl.replaceChildren();
  const metaRows = [
    ["Account Status", formatStatusLabel(user)],
    ["Email", user.email || "-"],
    ["Phone", user.phone || "-"],
    ["Gender", user.gender || "-"],
    ["Date of Birth", user.dob || "-"],
    [
      "Interests",
      Array.isArray(user.interests) && user.interests.length
        ? user.interests.join(", ")
        : "-",
    ],
    [
      "Followers List",
      Array.isArray(user.followerHandles) && user.followerHandles.length
        ? user.followerHandles.join(", ")
        : "-",
    ],
    [
      "Following List",
      Array.isArray(user.followingHandles) && user.followingHandles.length
        ? user.followingHandles.join(", ")
        : "-",
    ],
  ];
  for (const [k, v] of metaRows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    detailProfileMetaEl.append(dt, dd);
  }

  detailActivityFeedEl.replaceChildren();
  if (!recentFeed.length) {
    const li = document.createElement("li");
    li.className = "empty-note";
    li.textContent = "No recent activity logged for this user.";
    detailActivityFeedEl.appendChild(li);
  } else {
    for (const item of recentFeed) {
      const li = document.createElement("li");
      li.className = "activity-item";
      const top = document.createElement("div");
      top.className = "activity-item-top";
      const type = document.createElement("span");
      type.className = "activity-type";
      type.textContent = item.type;
      const time = document.createElement("span");
      time.textContent = item.createdAt
        ? new Date(item.createdAt).toLocaleString()
        : item.meta;
      top.append(type, time);
      const body = document.createElement("div");
      body.className = "activity-text";
      body.textContent = item.text;
      li.append(top, body);
      detailActivityFeedEl.appendChild(li);
    }
  }

  detailHeaderEl.hidden = false;
  detailKpisEl.hidden = false;
  detailChartsEl.hidden = false;
  detailLowerEl.hidden = false;
}

async function loadUserActivity(handle) {
  detailStatusEl.dataset.error = "false";
  detailStatusEl.textContent = `Loading live activity for ${handle}...`;
  detailHeaderEl.hidden = true;
  detailKpisEl.hidden = true;
  detailChartsEl.hidden = true;
  detailLowerEl.hidden = true;

  try {
    const res = await fetch(
      `${ACTIVITY_API}?handle=${encodeURIComponent(handle)}&t=${Date.now()}`,
      { cache: "no-store" }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    renderUserAnalytics(data);
    detailStatusEl.textContent = `Live activity for ${data.user.handle} • Updated ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    detailStatusEl.dataset.error = "true";
    detailStatusEl.textContent = `Unable to load user activity (${err.message})`;
  }
}

function showUserPage(handle, pushHistory = true) {
  activeHandle = handle;
  if (pushHistory) {
    const url = new URL(window.location.href);
    url.searchParams.set("user", handle);
    history.pushState({ user: handle }, "", url);
  }
  tableView.hidden = true;
  userView.hidden = false;
  loadUserActivity(handle);
}

function showTablePage(pushHistory = true) {
  activeHandle = "";
  if (pushHistory) {
    const url = new URL(window.location.href);
    url.searchParams.delete("user");
    history.pushState({}, "", url);
  }
  userView.hidden = true;
  tableView.hidden = false;
  loadUsers();
}

function openModerationModal(user) {
  selectedModUser = user;
  const st = getEffectiveStatus(user);
  modUserSummary.textContent = `${user.name || user.handle} (${user.handle || ""})`;
  modCurrentStatus.textContent = `Current status: ${formatStatusLabel(user)}`;
  modError.hidden = true;
  modError.textContent = "";
  modActivateBtn.hidden = st === "active";
  modSuspendBtn.disabled = false;
  modBanBtn.disabled = false;
  modActivateBtn.disabled = false;
  modDialog.showModal();
}

async function applyModeration(action) {
  if (!selectedModUser) return;
  modSuspendBtn.disabled = true;
  modBanBtn.disabled = true;
  modActivateBtn.disabled = true;
  modError.hidden = true;

  try {
    const res = await fetch(MODERATION_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handle: selectedModUser.handle,
        action,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    if (activeHandle) {
      await loadUserActivity(activeHandle);
    } else if (Array.isArray(data.users)) {
      renderUsers(data.users);
      statusEl.dataset.error = "false";
      statusEl.textContent = `Live users: ${data.users.length} • Updated ${new Date().toLocaleTimeString()}`;
    } else {
      await loadUsers();
    }
    modDialog.close();
  } catch (err) {
    modError.textContent = err.message || "Failed to update account status";
    modError.hidden = false;
    modSuspendBtn.disabled = false;
    modBanBtn.disabled = false;
    modActivateBtn.disabled = false;
  }
}

function renderUsers(users) {
  tbody.replaceChildren();

  if (users.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = "No users found.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const user of users) {
    const tr = document.createElement("tr");
    const st = getEffectiveStatus(user);

    const nameTh = document.createElement("th");
    nameTh.scope = "row";
    const userCell = document.createElement("div");
    userCell.className = "user-cell";

    const nameRow = document.createElement("div");
    nameRow.className = "user-name-row";
    const nameSpan = document.createElement("span");
    nameSpan.className = "user-name";
    nameSpan.textContent = user.name || user.handle || "Unnamed";
    nameRow.appendChild(nameSpan);

    if (st !== "active") {
      const badge = document.createElement("span");
      badge.className = `status-badge ${st}`;
      badge.textContent = st === "banned" ? "Banned" : "Suspended 14d";
      nameRow.appendChild(badge);
    }

    const handleSpan = document.createElement("span");
    handleSpan.className = "user-handle";
    handleSpan.textContent = user.handle || "";
    userCell.append(nameRow, handleSpan);
    nameTh.appendChild(userCell);

    const watchTd = document.createElement("td");
    watchTd.textContent = formatWatchTime(user.watchTimeSeconds);

    const followersTd = document.createElement("td");
    followersTd.textContent = String(getFollowersCount(user));

    const followingTd = document.createElement("td");
    followingTd.textContent = String(getFollowingCount(user));

    const actionTd = document.createElement("td");
    const actionGroup = document.createElement("div");
    actionGroup.className = "action-group";

    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "btn-view";
    viewBtn.textContent = "View";
    viewBtn.addEventListener("click", () => showUserPage(user.handle));

    const manageBtn = document.createElement("button");
    manageBtn.type = "button";
    manageBtn.className = "btn-manage";
    manageBtn.textContent = "Suspend / Ban";
    manageBtn.addEventListener("click", () => openModerationModal(user));

    actionGroup.append(viewBtn, manageBtn);
    actionTd.appendChild(actionGroup);

    tr.append(nameTh, watchTd, followersTd, followingTd, actionTd);
    tbody.appendChild(tr);
  }
}

async function loadUsers() {
  try {
    const res = await fetch(`${BASE_API}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const users = await res.json();
    renderUsers(Array.isArray(users) ? users : []);
    statusEl.dataset.error = "false";
    statusEl.textContent = `Live users: ${users.length} • Updated ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    statusEl.dataset.error = "true";
    statusEl.textContent = `Unable to load live users (${err.message})`;
  }
}

backToUsersBtn.addEventListener("click", () => showTablePage(true));
detailManageBtn.addEventListener("click", () => {
  if (currentDetailUser) openModerationModal(currentDetailUser);
});

window.addEventListener("popstate", () => {
  const h = getHandleFromUrl();
  if (h) showUserPage(h, false);
  else showTablePage(false);
});

modCloseBtn.addEventListener("click", () => modDialog.close());
modSuspendBtn.addEventListener("click", () => applyModeration("suspend"));
modBanBtn.addEventListener("click", () => applyModeration("ban"));
modActivateBtn.addEventListener("click", () => applyModeration("activate"));

if (!("closedBy" in HTMLDialogElement.prototype)) {
  const outside = (e) => {
    const r = modDialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };
  let pressedOutside = false;
  modDialog.addEventListener("pointerdown", (e) => {
    pressedOutside = outside(e);
  });
  modDialog.addEventListener("pointerup", (e) => {
    if (pressedOutside && outside(e)) modDialog.close();
  });
}

if (activeHandle) {
  showUserPage(activeHandle, false);
} else {
  loadUsers();
}

setInterval(() => {
  if (activeHandle) loadUserActivity(activeHandle);
  else loadUsers();
}, 15_000);
