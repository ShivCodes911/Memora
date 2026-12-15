(() => {
  const BLOCKED_HOSTS = ["localhost", "127.0.0.1"];
  const SENSITIVE_KEYWORDS = ["signin", "login", "bank", "checkout", "payment", "otp"];

  let lastKey = "";
  let timer = null;

  function shouldSkipPage() {
    const host = window.location.hostname.toLowerCase();
    if (BLOCKED_HOSTS.includes(host)) return true;
    const hrefLower = window.location.href.toLowerCase();
    return SENSITIVE_KEYWORDS.some((kw) => hrefLower.includes(kw));
  }

  function extractPageInfo() {
    const url = window.location.href;
    let title = (document.title || "").trim();

    // Trim common platform & search engine suffixes so embeddings match cleaner topic text
    title = title
      .replace(/\s*-\s*(YouTube|Brave Search|Google Search|Bing|DuckDuckGo|Reddit)$/i, "")
      .replace(/\s*:\s*r\/[^\s]+$/i, "")
      .replace(/\s*•\s*Instagram.*$/i, "")
      .replace(/\s+on\s+Instagram.*$/i, "")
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

  function notifyBackground() {
    if (shouldSkipPage()) {
      lastKey = "";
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

  // Initial load
  scheduleCheck(1200);

  // Catch YouTube / Instagram / X SPA navigation without full reload
  window.addEventListener("yt-navigate-finish", () => scheduleCheck(1200));
  window.addEventListener("popstate", () => scheduleCheck(1200));

  const titleEl = document.querySelector("title");
  if (titleEl) {
    const observer = new MutationObserver(() => scheduleCheck(1500));
    observer.observe(titleEl, { childList: true });
  }

  // Allow popup to request fresh metadata from the active tab directly
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "GET_PAGE_INFO") {
      sendResponse(extractPageInfo());
    }
  });
})();
