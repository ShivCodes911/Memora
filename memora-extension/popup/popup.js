const DEFAULT_BACKEND_URL = "http://localhost:3000";

const loginView = document.getElementById("loginView");
const mainView = document.getElementById("mainView");
const signOutBtn = document.getElementById("signOutBtn");
const loginStatus = document.getElementById("loginStatus");
const mainStatus = document.getElementById("mainStatus");

const pageTitleEl = document.getElementById("pageTitle");
const pageUrlEl = document.getElementById("pageUrl");
const matchesBox = document.getElementById("matchesBox");
const matchesHeader = document.getElementById("matchesHeader");
const matchesList = document.getElementById("matchesList");
const noteInput = document.getElementById("noteInput");
const saveBtn = document.getElementById("saveBtn");
const recheckBtn = document.getElementById("recheckBtn");

let currentTab = null;
let currentPage = { url: "", title: "", description: "" };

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
    pageTitleEl.textContent = "Open a YouTube, Instagram, or web page to check.";
    pageUrlEl.textContent = "";
    saveBtn.disabled = true;
    recheckBtn.disabled = true;
    return;
  }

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

  currentPage = pageInfo || entry?.page || {
    url: tab.url,
    title: (tab.title || "").trim(),
    description: "",
  };

  pageTitleEl.textContent = currentPage.title || "Untitled Page";
  pageUrlEl.textContent = currentPage.url || "";

  if (entry?.matches) {
    renderMatches(entry.matches);
  } else if (currentPage.title) {
    await runManualCheck();
  }
}

async function runManualCheck() {
  if (!currentTab?.id || !currentPage.title) return;
  recheckBtn.disabled = true;
  setStatus(mainStatus, "Checking vault with ML...");
  const res = await chrome.runtime.sendMessage({
    type: "MANUAL_CHECK",
    tabId: currentTab.id,
    payload: currentPage,
  });
  recheckBtn.disabled = false;

  if (res?.unauthorized) {
    showLoginView();
    return;
  }
  const matches = res?.matches || [];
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
  if (!currentPage.url || !currentPage.title) return;
  saveBtn.disabled = true;
  setStatus(mainStatus, "Saving to Memora...");

  const res = await chrome.runtime.sendMessage({
    type: "SAVE_BOOKMARK",
    payload: {
      url: currentPage.url,
      title: currentPage.title,
      description: noteInput.value.trim() || currentPage.description || "",
    },
  });

  saveBtn.disabled = false;
  if (res?.ok) {
    noteInput.value = "";
    setStatus(mainStatus, "Saved to Memora vault! ✨", "ok");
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
