import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { BACKEND_URL } from "../config";

type PushPermission = NotificationPermission | "unsupported";

const isPushSupported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// the VAPID key arrives as base64url text, but the browser wants raw bytes
function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

// used by the toggle AND by logout, so the next person on this browser doesn't get your pushes
export async function unsubscribeThisBrowser() {
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  // backend first (needs the token); if it fails, the dead endpoint is cleaned up on the next send (410)
  await axios
    .delete(`${BACKEND_URL}/api/v1/notifications/unsubscribe`, {
      headers: authHeader(),
      data: { endpoint: subscription.endpoint },
    })
    .catch(() => {});
  await subscription.unsubscribe();
}

export function usePushNotifications() {
  const [permission, setPermission] = useState<PushPermission>(() =>
    isPushSupported() ? Notification.permission : "unsupported"
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // on load: is this browser already subscribed?
  useEffect(() => {
    if (!isPushSupported()) return;
    navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => setIsSubscribed(Boolean(subscription)))
      .catch(() => setIsSubscribed(false));
  }, []);

  // must be called from a click: browsers block permission prompts on page load
  const enablePush = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setMessage("Notifications are blocked. Allow them from the lock icon in the address bar.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const { data } = await axios.get(`${BACKEND_URL}/api/v1/notifications/vapid-public-key`);
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(data.publicKey),
        }));
      await axios.post(`${BACKEND_URL}/api/v1/notifications/subscribe`, subscription.toJSON(), {
        headers: authHeader(),
      });
      setIsSubscribed(true);
      setMessage("Notifications are on for this browser.");
    } catch (err) {
      // show which step failed: the backend's message, or the browser's error
      const reason = axios.isAxiosError(err)
        ? err.response?.data?.message ?? err.message
        : err instanceof Error ? err.message : String(err);
      console.error("enablePush failed", err);
      setMessage(`Couldn't turn on notifications: ${reason}`);
    } finally {
      setBusy(false);
    }
  }, []);

  const disablePush = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      await unsubscribeThisBrowser();
      setIsSubscribed(false);
      setMessage("Notifications are off for this browser.");
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await axios.post(`${BACKEND_URL}/api/v1/notifications/test`, {}, { headers: authHeader() });
      setMessage(data.message);
    } catch (err) {
      setMessage(axios.isAxiosError(err) && err.response?.data?.message ? err.response.data.message : "Test failed.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { permission, isSubscribed, busy, message, enablePush, disablePush, sendTest };
}
