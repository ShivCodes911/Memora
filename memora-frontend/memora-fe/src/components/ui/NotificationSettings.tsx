import { usePushNotifications } from "../../hooks/usePushNotifications";

export function NotificationSettings({ isDark }: { isDark: boolean }) {
  const { permission, isSubscribed, busy, message, enablePush, disablePush, sendTest } = usePushNotifications();

  const card = isDark ? "bg-[#202020] border-gray-800" : "bg-white border-gray-200";
  const muted = isDark ? "text-gray-400" : "text-gray-500";

  return (
    <div className="max-w-xl">
      <div className={`border rounded-xl p-5 ${card}`}>
        <h2 className={`text-sm font-semibold ${isDark ? "text-gray-100" : "text-gray-900"}`}>Browser notifications</h2>
        <p className={`text-xs mt-1 ${muted}`}>
          Get reminders from Memora on this device, even when the tab is closed.
        </p>

        {permission === "unsupported" ? (
          <p className={`text-xs mt-4 ${muted}`}>This browser doesn't support push notifications.</p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              onClick={isSubscribed ? disablePush : enablePush}
              disabled={busy}
              className={`px-4 py-2 rounded-md text-xs font-semibold disabled:opacity-50 ${
                isSubscribed
                  ? isDark ? "bg-gray-800 text-gray-200" : "bg-gray-100 text-gray-800"
                  : "bg-purple-600 text-white"
              }`}
            >
              {isSubscribed ? "Turn off" : "Enable notifications"}
            </button>
            {isSubscribed && (
              <button
                onClick={sendTest}
                disabled={busy}
                className={`px-4 py-2 rounded-md text-xs font-semibold border disabled:opacity-50 ${
                  isDark ? "border-gray-700 text-gray-200" : "border-gray-300 text-gray-800"
                }`}
              >
                Send test notification
              </button>
            )}
          </div>
        )}

        {message && <p className={`text-xs mt-3 ${muted}`}>{message}</p>}
      </div>
    </div>
  );
}
