// take over open tabs right away, so a notification click can steer them
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// a push arrived from the backend → show it
self.addEventListener("push", (event) => {
  let data = { title: "Memora", body: "", url: "/dashboard", tag: undefined };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // not JSON, keep the defaults
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/favicon.svg",
      badge: "/favicon.svg",
      tag: data.tag,
      data: { url: data.url },
    })
  );
});

// click → focus an open Memora tab, or open a new one
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/dashboard", self.location.origin);
  // only same-site links, so a bad payload can't send users to another site
  const url = target.origin === self.location.origin ? target.href : `${self.location.origin}/dashboard`;

  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin === self.location.origin) {
        await tab.focus();
        return tab.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});
