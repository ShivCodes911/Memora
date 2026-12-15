const DEFAULT_BACKEND_URL = "http://localhost:3000";

const loginView = document.getElementById("loginView");
const mainView = document.getElementById("mainView");
const signOutBtn = document.getElementById("signOutBtn");
const loginStatus = document.getElementById("loginStatus");
const mainStatus = document.getElementById("mainStatus");

const titleInput = document.getElementById("titleInput");
const typeBadgeEl = document.getElementById("typeBadge");
const pageUrlEl = document.getElementById("pageUrl");
const matchesBox = document.getElementById("matchesBox");
const matchesHeader = document.getElementById("matchesHeader");
const matchesList = document.getElementById("matchesList");
const collectionSelect = document.getElementById("collectionSelect");
const noteInput = document.getElementById("noteInput");
const saveBtn = document.getElementById("saveBtn");
const recheckBtn = document.getElementById("recheckBtn");

let currentTab = null;
let currentPage = { url: "", title: "", description: "" };

const TYPE_LABELS = {
  youtube: "YouTube",
  twitter: "X / Twitter",
  reddit: "Reddit",
  instagram: "Instagram",
  pdf: "PDF",
  video: "Video",
  image: "Image",
  audio: "Audio",
  article: "Article",
};

function detectDisplayType(url) {
  const lower = (url || "").toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "twitter";
  if (lower.includes("reddit.com") || lower.includes("redd.it")) return "reddit";
  if (lower.includes("instagram.com")) return "instagram";
  if (
    lower.includes(".pdf") ||
    lower.includes("/pdf") ||
    lower.includes("arxiv.org/pdf") ||
    lower.includes("drive.google.com") ||
    lower.includes("docs.google.com")
  ) {
    return "pdf";
  }
  if (/\.(mp4|webm|mov|mkv)(\?|$)/i.test(lower)) return "video";
  if (/\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(lower)) return "image";
  if (/\.(mp3|wav|ogg|m4a)(\?|$)/i.test(lower) || lower.includes("open.spotify.com")) return "audio";
  return "article";
}

async function loadCollections() {
  const res = await chrome.runtime.sendMessage({ type: "GET_COLLECTIONS" });
  if (res?.unauthorized) {
    showLoginView();
    return;
  }

  const prevValue = collectionSelect.value;
  collectionSelect.textContent = "";

  const rootOpt = document.createElement("option");
  rootOpt.value = "";
  rootOpt.textContent = "General Vault";
  collectionSelect.appendChild(rootOpt);

  const list = Array.isArray(res?.collections) ? res.collections : [];
  for (const col of list) {
    const opt = document.createElement("option");
    opt.value = col._id;
    opt.textContent = col.title;
    collectionSelect.appendChild(opt);
  }

  if (prevValue && list.some((c) => c._id === prevValue)) {
    collectionSelect.value = prevValue;
  }
}

function setStatus(el, text, kind = "") {
  el.textContent = text;
  el.className = kind ? `status ${kind}` : "status";
}

function renderMatches(matches) {
  matchesList.textContent = "";
  if (!Array.isArray(matches) || matches.length === 0) {
    matchesBox.classList.add("hidden");
    return;
  }

  matchesBox.classList.remove("hidden");
  matchesHeader.textContent = `✨ Already saved ${matches.length} similar ${matches.length === 1 ? "memory" : "memories"}`;

  for (const m of matches) {
    const linkEl = document.createElement("a");
    linkEl.className = "match-card";
    linkEl.href = m.link;
    linkEl.target = "_blank";
    linkEl.rel = "noopener noreferrer";

    const nameEl = document.createElement("span");
    nameEl.className = "match-name";
    nameEl.textContent = m.title;

    const scoreEl = document.createElement("span");
    scoreEl.className = "match-score";
    scoreEl.textContent = m.matchReason === "exact_url" ? "Exact Link" : `${Math.round(m.similarity * 100)}% match`;

    linkEl.appendChild(nameEl);
    linkEl.appendChild(scoreEl);
    matchesList.appendChild(linkEl);
  }
}

async function loadActiveTabInfo() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab || null;

  if (!tab?.id || !tab.url || !tab.url.startsWith("http")) {
    titleInput.value = "";
    titleInput.placeholder = "Open a YouTube, Instagram, or web page to check.";
    titleInput.disabled = true;
    typeBadgeEl.textContent = "Page";
    pageUrlEl.textContent = "";
    collectionSelect.disabled = true;
    saveBtn.disabled = true;
    recheckBtn.disabled = true;
    renderMatches([]);
    return;
  }

  titleInput.disabled = false;
  collectionSelect.disabled = false;
  saveBtn.disabled = false;
  recheckBtn.disabled = false;

  // Try cached result from background script first
  const cached = await chrome.storage.session.get(`tab_${tab.id}`);
  const entry = cached[`tab_${tab.id}`];

  let pageInfo = null;
  try {
    pageInfo = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_INFO" });
  } catch {
    pageInfo = null;
  }

  currentPage = pageInfo || (entry?.page?.url === tab.url ? entry.page : null) || {
    url: tab.url,
    title: (tab.title || "").trim(),
    description: "",
  };

  titleInput.value = currentPage.title || "";
  typeBadgeEl.textContent = TYPE_LABELS[detectDisplayType(currentPage.url)] || "Article";
  pageUrlEl.textContent = currentPage.url || "";

  const isFreshCache =
    entry?.page?.url === currentPage.url &&
    Array.isArray(entry?.matches) &&
    Date.now() - (entry.checkedAt || 0) < 5 * 60 * 1000;

  if (isFreshCache) {
    renderMatches(entry.matches);
    setStatus(
      mainStatus,
      entry.matches.length > 0 ? "Similar bookmark(s) found above." : "No duplicates found — safe to save!",
      entry.matches.length > 0 ? "" : "ok"
    );
  } else if (currentPage.title) {
    await runManualCheck();
  }
}

async function runManualCheck() {
  const titleToCheck = titleInput.value.trim() || currentPage.title;
  if (!currentTab?.id || !titleToCheck) return;
  recheckBtn.disabled = true;
  setStatus(mainStatus, "Checking vault with ML...");
  const res = await chrome.runtime.sendMessage({
    type: "MANUAL_CHECK",
    tabId: currentTab.id,
    payload: {
      url: currentPage.url,
      title: titleToCheck,
      description: currentPage.description || "",
    },
  });
  recheckBtn.disabled = false;

  if (res?.unauthorized) {
    showLoginView();
    return;
  }
  if (!res || res.offline || res.error) {
    renderMatches([]);
    setStatus(mainStatus, "Cannot reach Memora backend — check server or URL.", "err");
    return;
  }
  const matches = res.matches || [];
  renderMatches(matches);
  setStatus(
    mainStatus,
    matches.length > 0 ? "Similar bookmark(s) found above." : "No duplicates found — safe to save!",
    matches.length > 0 ? "" : "ok"
  );
}

function showLoginView() {
  loginView.classList.remove("hidden");
  mainView.classList.add("hidden");
  signOutBtn.classList.add("hidden");
}

function showMainView() {
  loginView.classList.add("hidden");
  mainView.classList.remove("hidden");
  signOutBtn.classList.remove("hidden");
  loadCollections();
  loadActiveTabInfo();
}

loginView.addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("usernameInput").value.trim();
  const password = document.getElementById("passwordInput").value;
  const backendUrl = document.getElementById("backendInput").value.trim().replace(/\/+$/, "") || DEFAULT_BACKEND_URL;

  const loginBtn = document.getElementById("loginBtn");
  loginBtn.disabled = true;
  setStatus(loginStatus, "Signing in...");

  try {
    const res = await fetch(`${backendUrl}/api/v1/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();

    if (!res.ok || !data.token) {
      setStatus(loginStatus, data.message || "Sign in failed", "err");
      loginBtn.disabled = false;
      return;
    }

    await chrome.storage.local.set({ token: data.token, backendUrl, username });
    setStatus(loginStatus, "");
    showMainView();
  } catch {
    setStatus(loginStatus, "Cannot reach backend server.", "err");
  } finally {
    loginBtn.disabled = false;
  }
});

signOutBtn.addEventListener("click", async () => {
  await chrome.storage.local.remove(["token"]);
  showLoginView();
});

recheckBtn.addEventListener("click", runManualCheck);

saveBtn.addEventListener("click", async () => {
  const editedTitle = titleInput.value.trim();
  if (!currentPage.url || !editedTitle) {
    setStatus(mainStatus, "Title is required.", "err");
    return;
  }
  saveBtn.disabled = true;
  setStatus(mainStatus, "Saving to Memora...");

  const res = await chrome.runtime.sendMessage({
    type: "SAVE_BOOKMARK",
    payload: {
      url: currentPage.url,
      title: editedTitle,
      description: noteInput.value.trim(),
      collectionId: collectionSelect.value || null,
    },
  });

  saveBtn.disabled = false;
  if (res?.unauthorized) {
    showLoginView();
    return;
  }
  if (res?.ok) {
    noteInput.value = "";
    setStatus(mainStatus, "Saved to Memora vault!", "ok");
    await runManualCheck();
  } else {
    setStatus(mainStatus, res?.message || "Failed to save.", "err");
  }
});

(async function init() {
  const { token, backendUrl } = await chrome.storage.local.get(["token", "backendUrl"]);
  if (backendUrl) {
    document.getElementById("backendInput").value = backendUrl;
  }
  if (token) {
    showMainView();
  } else {
    showLoginView();
  }
})();
