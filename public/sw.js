/* SoloWeed push-only service worker. It intentionally does not cache pages. */
self.addEventListener("install", function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  var payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "SoloWeed", body: "Tienes una actualización de precio.", url: "/alertas" };
  }

  var title = typeof payload.title === "string" && payload.title ? payload.title : "SoloWeed";
  var body = typeof payload.body === "string" && payload.body ? payload.body : "Revisa tus alertas de precio.";
  var url = safePath(payload.url);
  var tag = typeof payload.tag === "string" ? payload.tag.slice(0, 64) : "soloweed-price-alert";

  event.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: "/icon-192.png",
    badge: "/badge-96.png",
    tag: tag,
    data: { url: url },
  }));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = safePath(event.notification.data && event.notification.data.url);
  var targetUrl = new URL(url, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
    for (var i = 0; i < clients.length; i += 1) {
      var client = clients[i];
      if ("focus" in client) {
        return client.focus().then(function (focused) {
          if (focused && "navigate" in focused && focused.url !== targetUrl) {
            return focused.navigate(url);
          }
          return focused;
        });
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(url);
    return undefined;
  }));
});

function safePath(value) {
  try {
    var parsed = new URL(typeof value === "string" ? value : "/alertas", self.location.origin);
    return parsed.origin === self.location.origin ? parsed.pathname + parsed.search + parsed.hash : "/alertas";
  } catch {
    return "/alertas";
  }
}
