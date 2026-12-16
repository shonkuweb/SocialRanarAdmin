const tbody = document.getElementById("users-tbody");
const statusEl = document.getElementById("status");
const dialog = document.getElementById("user-dialog");
const dialogTitle = document.getElementById("user-dialog-title");
const dialogDetails = document.getElementById("user-dialog-details");
const dialogCloseBtn = document.getElementById("dialog-close-btn");
const dialogDoneBtn = document.getElementById("dialog-done-btn");

const API_URL = window.location.pathname.endsWith("/admin")
  ? "./admin/api/users"
  : "./api/users";

function formatWatchTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  if (total < 60) return `${total}s`;
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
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

    const nameTh = document.createElement("th");
    nameTh.scope = "row";
    const userCell = document.createElement("div");
    userCell.className = "user-cell";
    const nameSpan = document.createElement("span");
    nameSpan.className = "user-name";
    nameSpan.textContent = user.name || user.handle || "Unnamed";
    const handleSpan = document.createElement("span");
    handleSpan.className = "user-handle";
    handleSpan.textContent = user.handle || "";
    userCell.append(nameSpan, handleSpan);
    nameTh.appendChild(userCell);

    const watchTd = document.createElement("td");
    watchTd.textContent = formatWatchTime(user.watchTimeSeconds);

    const followersTd = document.createElement("td");
    followersTd.textContent = String(getFollowersCount(user));

    const followingTd = document.createElement("td");
    followingTd.textContent = String(getFollowingCount(user));

    const actionTd = document.createElement("td");
    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "btn-view";
    viewBtn.textContent = "View";
    viewBtn.addEventListener("click", () => openUserModal(user));
    actionTd.appendChild(viewBtn);

    tr.append(nameTh, watchTd, followersTd, followingTd, actionTd);
    tbody.appendChild(tr);
  }
}

async function loadUsers() {
  try {
    const res = await fetch(`${API_URL}?t=${Date.now()}`, {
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

if (!("closedBy" in HTMLDialogElement.prototype)) {
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (e) => {
    pressedOutside = outside(e);
  });
  dialog.addEventListener("pointerup", (e) => {
    if (pressedOutside && outside(e)) dialog.close();
  });
}

loadUsers();
setInterval(loadUsers, 15_000);
