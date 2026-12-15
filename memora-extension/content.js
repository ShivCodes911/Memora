(() => {
  const BLOCKED_HOSTS = ["localhost", "127.0.0.1"];
  const SENSITIVE_KEYWORDS = ["signin", "login", "bank", "checkout", "payment", "otp"];
  const HOST_ID = "memora-vault-toast-host";

  let lastKey = "";
  let lastPopupSignature = "";
  let timer = null;
  let hideTimer = null;

  function shouldSkipPage() {
    const host = window.location.hostname.toLowerCase();
    if (BLOCKED_HOSTS.includes(host)) return true;
    const hrefLower = window.location.href.toLowerCase();
    return SENSITIVE_KEYWORDS.some((kw) => hrefLower.includes(kw));
  }

  function extractInstagramInfo() {
    const path = window.location.pathname;
    const isPostOrReel = /^\/(?:p|reel|reels|tv)\//i.test(path);

    // Search input when browsing/searching (e.g. typing "maggi recipe")
    const searchInput = document.querySelector(
      'input[aria-label*="Search" i], input[placeholder*="Search" i]'
    );
    const searchQuery = searchInput && typeof searchInput.value === "string"
      ? searchInput.value.trim()
      : "";

    // Active post/reel modal or page caption
    const scope = document.querySelector('[role="dialog"]') || document.querySelector("main") || document;
    const h1Text = scope.querySelector("h1")?.textContent?.trim() || "";

    let captionText = "";
    if (!h1Text) {
      const spans = scope.querySelectorAll('span[dir="auto"], div[dir="auto"]');
      for (const el of spans) {
        const txt = (el.textContent || "").trim();
        if (txt.length >= 12 && !/^(Follow|Following|Like|Comment|Share|Save|View all \d+ comments)$/i.test(txt)) {
          captionText = txt;
          break;
        }
      }
    }

    const bestBody = h1Text || captionText;
    let rawTitle = (document.title || "")
      .replace(/\s*•\s*Instagram.*$/i, "")
      .replace(/\s+on\s+Instagram.*$/i, "")
      .replace(/^Instagram$/i, "")
      .trim();

    if (isPostOrReel && bestBody) {
      rawTitle = bestBody;
    } else if (!rawTitle && searchQuery.length >= 3) {
      rawTitle = searchQuery;
    } else if (!rawTitle && bestBody) {
      rawTitle = bestBody;
    }

    return {
      url: window.location.href,
      title: rawTitle.slice(0, 300),
      description: (bestBody || searchQuery).slice(0, 800),
    };
  }

  function extractPageInfo() {
    const host = window.location.hostname.toLowerCase();
    if (host.includes("instagram.com")) {
      return extractInstagramInfo();
    }

    const url = window.location.href;
    let title = (document.title || "").trim();

    title = title
      .replace(/\s*-\s*(YouTube|Brave Search|Google Search|Bing|DuckDuckGo|Reddit)$/i, "")
      .replace(/\s*:\s*r\/[^\s]+$/i, "")
      .replace(/\s*\/\s*X$/i, "")
      .trim();

    const metaDesc =
      document.querySelector('meta[name="description"]')?.getAttribute("content") ||
      document.querySelector('meta[property="og:description"]')?.getAttribute("content") ||
      "";

    return {
      url,
      title: title.slice(0, 300),
      description: metaDesc.trim().slice(0, 800),
    };
  }

  function removeFloatingPopup() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
  }

  function showFloatingPopup(matches, page) {
    if (!Array.isArray(matches) || matches.length === 0) {
      removeFloatingPopup();
      return;
    }

    const sig = `${page?.url || window.location.href}::${matches.map((m) => m._id).join(",")}`;
    if (sig === lastPopupSignature && document.getElementById(HOST_ID)) return;
    lastPopupSignature = sig;

    removeFloatingPopup();

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = "all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;";

    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      .card{width:310px;background:#141418;color:#f3f4f6;border:1px solid rgba(139,92,246,.45);border-radius:14px;padding:12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.45);font-size:12px;line-height:1.4;}
      .top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}
      .badge{font-weight:700;color:#c4b5fd;font-size:12px;}
      .close{background:none;border:none;color:#9ca3af;cursor:pointer;font-size:16px;line-height:1;padding:2px 4px;border-radius:6px;}
      .close:hover{background:rgba(255,255,255,.1);color:#fff;}
      .list{display:flex;flex-direction:column;gap:6px;margin-bottom:10px;}
      .item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.06);color:#f9fafb;text-decoration:none;border:1px solid rgba(255,255,255,.08);}
      .item:hover{border-color:rgba(139,92,246,.6);background:rgba(139,92,246,.14);}
      .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-weight:500;}
      .score{font-size:10px;font-weight:700;color:#ddd6fe;background:rgba(139,92,246,.28);padding:2px 6px;border-radius:999px;flex-shrink:0;}
      .actions{display:flex;align-items:center;justify-content:space-between;gap:8px;}
      .save{flex:1;background:#7c3aed;color:#fff;border:none;border-radius:8px;padding:7px 10px;font-size:11px;font-weight:700;cursor:pointer;}
      .save:hover{background:#6d28d9;}
      .save:disabled{opacity:.6;cursor:default;}
      .hint{font-size:10px;color:#9ca3af;}
    `;

    const card = document.createElement("div");
    card.className = "card";

    const top = document.createElement("div");
    top.className = "top";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = `🧠 ${matches.length} related ${matches.length === 1 ? "memory" : "memories"} in Memora`;

    const closeBtn = document.createElement("button");
    closeBtn.className = "close";
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", removeFloatingPopup);

    top.appendChild(badge);
    top.appendChild(closeBtn);
    card.appendChild(top);

    const list = document.createElement("div");
    list.className = "list";
    for (const m of matches) {
      const a = document.createElement("a");
      a.className = "item";
      const safeHref = typeof m.link === "string" && /^https?:\/\//i.test(m.link) ? m.link : "#";
      a.href = safeHref;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const name = document.createElement("span");
      name.className = "name";
      name.textContent = m.title || "Saved memory";

      const score = document.createElement("span");
      score.className = "score";
      score.textContent = m.matchReason === "exact_url" ? "Exact" : `${Math.round((m.similarity || 0) * 100)}%`;

      a.appendChild(name);
      a.appendChild(score);
      list.appendChild(a);
    }
    card.appendChild(list);

    const actions = document.createElement("div");
    actions.className = "actions";

    const saveBtn = document.createElement("button");
    saveBtn.className = "save";
    saveBtn.type = "button";
    saveBtn.textContent = "Save anyway";
    saveBtn.addEventListener("click", async () => {
      const info = extractPageInfo();
      if (!info.title) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      try {
        const res = await chrome.runtime.sendMessage({
          type: "SAVE_BOOKMARK",
          payload: {
            url: info.url,
            title: info.title,
            description: info.description,
            collectionId: null,
          },
        });
        saveBtn.textContent = res?.ok ? "Saved!" : (res?.status === 409 ? "Already saved" : "Failed");
      } catch {
        saveBtn.textContent = "Error";
      }
    });

    actions.appendChild(saveBtn);
    card.appendChild(actions);

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.documentElement.appendChild(host);

    // Auto-dismiss after 12 seconds unless user hovers over it
    hideTimer = setTimeout(removeFloatingPopup, 12000);
    card.addEventListener("mouseenter", () => {
      if (hideTimer) clearTimeout(hideTimer);
    });
    card.addEventListener("mouseleave", () => {
      hideTimer = setTimeout(removeFloatingPopup, 6000);
    });
  }

  function notifyBackground() {
    if (shouldSkipPage()) {
      lastKey = "";
      removeFloatingPopup();
      chrome.runtime.sendMessage({ type: "CLEAR_TAB_BADGE" }).catch(() => {});
      return;
    }
    const info = extractPageInfo();
    if (!info.title || info.title.length < 4) return;

    const key = `${info.url}::${info.title}`;
    if (key === lastKey) return;
    lastKey = key;

    chrome.runtime.sendMessage({ type: "PAGE_CHANGED", payload: info }).catch(() => {});
  }

  function scheduleCheck(delayMs = 1500) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(notifyBackground, delayMs);
  }

  scheduleCheck(1200);

  window.addEventListener("yt-navigate-finish", () => scheduleCheck(1200));
  window.addEventListener("popstate", () => scheduleCheck(1200));

  // Catch Instagram search box typing without spamming requests
  document.addEventListener("input", (e) => {
    if (!window.location.hostname.toLowerCase().includes("instagram.com")) return;
    const target = e.target;
    if (target instanceof HTMLInputElement && /search/i.test(`${target.ariaLabel || ""} ${target.placeholder || ""}`)) {
      scheduleCheck(1000);
    }
  }, true);

  const titleEl = document.querySelector("title");
  if (titleEl) {
    const observer = new MutationObserver(() => scheduleCheck(1500));
    observer.observe(titleEl, { childList: true });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "GET_PAGE_INFO") {
      sendResponse(extractPageInfo());
    } else if (msg?.type === "TAB_URL_CHANGED") {
      lastKey = "";
      removeFloatingPopup();
      scheduleCheck(1400);
    } else if (msg?.type === "SIMILAR_MATCHES") {
      showFloatingPopup(msg.matches, msg.page);
    } else if (msg?.type === "HIDE_SIMILAR_POPUP") {
      removeFloatingPopup();
    }
  });
})();
