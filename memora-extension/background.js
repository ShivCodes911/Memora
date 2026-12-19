const DEFAULT_BACKEND_URL = "http://localhost:3000";

async function getSettings() {
  const data = await chrome.storage.local.get(["token", "backendUrl", "username"]);
  return {
    token: data.token || "",
    backendUrl: (data.backendUrl || DEFAULT_BACKEND_URL).replace(/\/+$/, ""),
    username: data.username || "",
  };
}

function detectContentType(url) {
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

async function updateBadge(tabId, count) {
  try {
    if (count > 0) {
      await chrome.action.setBadgeText({ tabId, text: String(count) });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#7164C0" });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
    }
  } catch {
    // Tab may have closed
  }
}

async function checkSimilarForTab(tabId, payload) {
  const { token, backendUrl } = await getSettings();
  if (!token || !payload?.title) {
    await updateBadge(tabId, 0);
    return { unauthorized: !token, matches: [] };
  }

  try {
    const response = await fetch(`${backendUrl}/api/v1/content/check-similar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 401) {
      await chrome.storage.local.remove(["token"]);
      await updateBadge(tabId, 0);
      return { unauthorized: true, matches: [] };
    }

    if (!response.ok) {
      await updateBadge(tabId, 0);
      return { error: true, matches: [] };
    }

    const result = await response.json();
    const matches = Array.isArray(result.matches) ? result.matches : [];
    await chrome.storage.session.set({
      [`tab_${tabId}`]: { page: payload, matches, checkedAt: Date.now() },
    });
    await updateBadge(tabId, matches.length);

    if (matches.length > 0) {
      chrome.tabs.sendMessage(tabId, {
        type: "SIMILAR_MATCHES",
        matches,
        page: payload,
      }).catch(() => {});
    } else {
      chrome.tabs.sendMessage(tabId, { type: "HIDE_SIMILAR_POPUP" }).catch(() => {});
    }

    return { matches, page: payload };
  } catch (err) {
    console.error("Memora extension checkSimilar error:", err);
    await updateBadge(tabId, 0);
    return { offline: true, matches: [] };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "PAGE_CHANGED" && sender.tab?.id) {
    checkSimilarForTab(sender.tab.id, msg.payload);
    return false;
  }

  if (msg?.type === "CLEAR_TAB_BADGE" && sender.tab?.id) {
    chrome.storage.session.remove(`tab_${sender.tab.id}`).catch(() => {});
    updateBadge(sender.tab.id, 0);
    return false;
  }

  if (msg?.type === "MANUAL_CHECK") {
    checkSimilarForTab(msg.tabId, msg.payload).then(sendResponse);
    return true;
  }

  if (msg?.type === "GET_COLLECTIONS") {
    (async () => {
      const { token, backendUrl } = await getSettings();
      if (!token) {
        sendResponse({ ok: false, unauthorized: true, collections: [] });
        return;
      }
      try {
        const res = await fetch(`${backendUrl}/api/v1/collections`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          await chrome.storage.local.remove(["token"]);
          sendResponse({ ok: false, unauthorized: true, collections: [] });
          return;
        }
        const data = await res.json();
        const collections = data?.data?.collection;
        sendResponse({
          ok: res.ok,
          collections: Array.isArray(collections) ? collections : [],
        });
      } catch {
        sendResponse({ ok: false, offline: true, collections: [] });
      }
    })();
    return true;
  }

  if (msg?.type === "SAVE_BOOKMARK") {
    (async () => {
      const { token, backendUrl } = await getSettings();
      if (!token) {
        sendResponse({ ok: false, message: "Please sign in first." });
        return;
      }
      try {
        const res = await fetch(`${backendUrl}/api/v1/content`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            link: msg.payload.url,
            type: detectContentType(msg.payload.url),
            title: msg.payload.title.slice(0, 200),
            description: msg.payload.description || "",
            collectionId: msg.payload.collectionId || null,
          }),
        });
        if (res.status === 401) {
          await chrome.storage.local.remove(["token"]);
          sendResponse({ ok: false, status: 401, unauthorized: true, message: "Session expired. Please sign in again." });
          return;
        }
        const data = await res.json();
        sendResponse({ ok: res.ok, status: res.status, message: data.message });
      } catch {
        sendResponse({ ok: false, message: "Could not reach Memora backend." });
      }
    })();
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    chrome.storage.session.remove(`tab_${tabId}`).catch(() => {});
    updateBadge(tabId, 0);
    chrome.tabs.sendMessage(tabId, {
      type: "TAB_URL_CHANGED",
      url: changeInfo.url,
    }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(`tab_${tabId}`).catch(() => {});
});
