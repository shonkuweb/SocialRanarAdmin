const tbody = document.getElementById("users-tbody");
const statusEl = document.getElementById("status");
const dialog = document.getElementById("user-dialog");
const dialogTitle = document.getElementById("user-dialog-title");
const dialogDetails = document.getElementById("user-dialog-details");
const dialogCloseBtn = document.getElementById("dialog-close-btn");
const dialogDoneBtn = document.getElementById("dialog-done-btn");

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

let selectedModUser = null;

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
    const daysLeft = Math.max(1, Math.ceil((until - Date.now()) / (24 * 60 * 60 * 1000)));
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

function openUserModal(user) {
  dialogTitle.textContent = user.name || user.handle || "User Details";
  dialogDetails.replaceChildren();

  const rows = [
    ["Name", user.name || "-"],
    ["Username", user.handle || "-"],
    ["Account Status", formatStatusLabel(user)],
    ["Watch Time", formatWatchTime(user.watchTimeSeconds)],
    ["Total Followers", String(getFollowersCount(user))],
    ["Total Following", String(getFollowingCount(user))],
    ["Email", user.email || "-"],
    ["Phone", user.phone || "-"],
    ["Gender", user.gender || "-"],
    ["Date of Birth", user.dob || "-"],
    ["Account Type", user.isPrivate ? "Private" : "Public"],
    ["Bio", user.bio || "-"],
    [
      "Interests",
      Array.isArray(user.interests) && user.interests.length > 0
        ? user.interests.join(", ")
        : "-",
    ],
  ];

  for (const [label, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dialogDetails.append(dt, dd);
  }

  dialog.showModal();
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
    if (Array.isArray(data.users)) {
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
    viewBtn.addEventListener("click", () => openUserModal(user));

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

dialogCloseBtn.addEventListener("click", () => dialog.close());
dialogDoneBtn.addEventListener("click", () => dialog.close());
modCloseBtn.addEventListener("click", () => modDialog.close());
modSuspendBtn.addEventListener("click", () => applyModeration("suspend"));
modBanBtn.addEventListener("click", () => applyModeration("ban"));
modActivateBtn.addEventListener("click", () => applyModeration("activate"));

if (!("closedBy" in HTMLDialogElement.prototype)) {
  for (const dlg of [dialog, modDialog]) {
    const outside = (e) => {
      const r = dlg.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    let pressedOutside = false;
    dlg.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e);
    });
    dlg.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e)) dlg.close();
    });
  }
}

loadUsers();
setInterval(loadUsers, 15_000);
