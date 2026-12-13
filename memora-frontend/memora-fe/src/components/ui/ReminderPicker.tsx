import { useEffect, useRef, useState } from "react";
import type { Reminder } from "../../types/reminder";

interface ReminderPickerProps {
  isDark: boolean;
  reminder: Reminder | null;
  onSave: (days: number, note: string) => Promise<void>;
  onRemove?: () => Promise<void>;
  onClose: () => void;
}

const PRESETS = [
  { label: "Tomorrow", days: 1 },
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
  { label: "1 month", days: 30 },
];

export function ReminderPicker({ isDark, reminder, onSave, onRemove, onClose }: ReminderPickerProps) {
  const [days, setDays] = useState(reminder?.days ?? 3);
  const [note, setNote] = useState(reminder?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch {
      setError("Couldn't save the reminder. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const pushOff = typeof Notification === "undefined" || Notification.permission !== "granted";
  const chip = (active: boolean) =>
    `px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
      active
        ? "bg-purple-600 text-white"
        : isDark ? "bg-white/5 text-gray-300 hover:bg-white/10" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
    }`;

  return (
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 top-6 z-50 w-60 rounded-xl border p-2.5 shadow-2xl backdrop-blur-xl ${
        isDark ? "bg-[#18181b]/98 border-white/10 text-gray-200" : "bg-white/98 border-gray-200 text-gray-800"
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <img
            width="16"
            height="16"
            src="https://img.icons8.com/sf-black-filled/64/clock.png"
            alt="clock"
            className={`w-4 h-4 object-contain shrink-0 ${
              isDark ? "invert opacity-90" : "opacity-80"
            }`}
          />
          <p className="text-xs font-semibold">Remind me in</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reminder picker"
          className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] cursor-pointer transition-colors ${
            isDark ? "text-gray-400 hover:text-white hover:bg-white/10" : "text-gray-500 hover:text-gray-800 hover:bg-gray-100"
          }`}
        >
          ✕
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-2">
        {PRESETS.map((preset) => (
          <button key={preset.days} type="button" onClick={() => setDays(preset.days)} className={chip(days === preset.days)}>
            {preset.label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2 text-[11px] mb-1.5">
        <input
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(e) => setDays(Math.min(365, Math.max(1, Number(e.target.value) || 1)))}
          className={`w-16 px-2 py-1 rounded-md text-xs outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
            isDark ? "bg-white/5 [color-scheme:dark]" : "bg-gray-100"
          }`}
        />
        <span className="text-gray-400">days, at 12:00 PM</span>
      </label>

      <input
        type="text"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Why? (optional)"
        className={`w-full px-2 py-1 rounded-md text-xs outline-none mb-1.5 ${isDark ? "bg-white/5 placeholder:text-gray-500" : "bg-gray-100 placeholder:text-gray-400"}`}
      />

      {pushOff && (
        <p className="text-[10px] leading-tight text-amber-500 mb-1.5">
          Enable notifications in Settings for popups.
        </p>
      )}
      {error && <p className="text-[10px] text-red-400 mb-1.5">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => run(() => onSave(days, note))}
          className="flex-1 px-3 py-1.5 rounded-md bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          {reminder ? "Update" : "Set reminder"}
        </button>
        {reminder && onRemove && (
          <button
            type="button"
            disabled={saving}
            onClick={() => run(onRemove)}
            className="px-3 py-1.5 rounded-md text-xs font-semibold text-red-400 hover:bg-red-500/15 disabled:opacity-50 cursor-pointer"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
