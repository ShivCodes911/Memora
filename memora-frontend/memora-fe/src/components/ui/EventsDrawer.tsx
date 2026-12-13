import { useEffect, useMemo, useState } from "react";
import type {
  CalendarEventItem,
  CalendarSyncSettings,
  EventCategory,
  EventRecommendation,
  SuggestedBookmark,
} from "../../hooks/useEvents";

interface EventsDrawerProps {
  open: boolean;
  onClose: () => void;
  events?: CalendarEventItem[];
  recommendations: EventRecommendation[];
  syncSettings: CalendarSyncSettings;
  loading: boolean;
  syncingCalendar: boolean;
  onCreateEvent: (payload: {
    title: string;
    description?: string;
    eventDate: string;
    category: EventCategory;
  }) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onBackfillEmbeddings: () => Promise<{ processed: number; updated: number }>;
  onSaveSyncSettings: (payload: {
    calendarIcsUrl?: string;
    syncFestivals?: boolean;
  }) => Promise<{ personalCount: number; festivalCount: number }>;
  onSyncCalendarNow: () => Promise<{ personalCount: number; festivalCount: number }>;
  onDrawerOpenSync?: () => void;
  onSelectContent: (item: SuggestedBookmark) => void;
  onToast?: (msg: string) => void;
  isDark?: boolean;
}

const CATEGORY_OPTIONS: { value: EventCategory; label: string; emoji: string }[] = [
  { value: "birthday", label: "Birthday", emoji: "🎂" },
  { value: "festival", label: "Festival", emoji: "🪔" },
  { value: "exam", label: "Exam / Study", emoji: "📚" },
  { value: "travel", label: "Travel", emoji: "✈️" },
  { value: "work", label: "Work / Interview", emoji: "💼" },
  { value: "shopping", label: "Shopping / Gift", emoji: "🎁" },
  { value: "other", label: "Other", emoji: "📅" },
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const toDateKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const buildMonthGrid = (monthCursor: Date) => {
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const gridStart = new Date(year, month, 1 - firstDayOfWeek);

  return Array.from({ length: 42 }, (_, idx) => {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
    return {
      date,
      key: toDateKey(date),
      isCurrentMonth: date.getMonth() === month,
    };
  });
};

const getTypeMeta = (type: string) => {
  switch (type) {
    case "pdf":
      return { label: "PDF", dotClass: "bg-rose-400" };
    case "youtube":
    case "video":
      return { label: "Video", dotClass: "bg-red-400" };
    case "twitter":
      return { label: "Post", dotClass: "bg-sky-400" };
    default:
      return { label: "Link", dotClass: "bg-violet-400" };
  }
};

export function EventsDrawer({
  open,
  onClose,
  recommendations,
  syncSettings,
  loading,
  syncingCalendar,
  onCreateEvent,
  onDeleteEvent,
  onBackfillEmbeddings,
  onSaveSyncSettings,
  onSyncCalendarNow,
  onDrawerOpenSync,
  onSelectContent,
  onToast,
  isDark = true,
}: EventsDrawerProps) {
  const todayKey = toDateKey(new Date());

  const [activePanel, setActivePanel] = useState<"none" | "add" | "sync">("none");
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState(todayKey);
  const [category, setCategory] = useState<EventCategory>("exam");
  const [description, setDescription] = useState("");
  const [icsUrlInput, setIcsUrlInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [syncingIndex, setSyncingIndex] = useState(false);

  useEffect(() => {
    if (!open) return;
    onDrawerOpenSync?.();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, onDrawerOpenSync]);

  const monthCells = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);

  const eventDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const rec of recommendations) {
      keys.add(toDateKey(new Date(rec.event.eventDate)));
    }
    return keys;
  }, [recommendations]);

  const visibleRecommendations = useMemo(() => {
    if (!selectedDateKey) return recommendations;
    return recommendations.filter(
      (rec) => toDateKey(new Date(rec.event.eventDate)) === selectedDateKey
    );
  }, [recommendations, selectedDateKey]);

  const handleOpenCreate = () => {
    if (activePanel === "add") {
      setActivePanel("none");
      return;
    }
    setEventDate(selectedDateKey ?? todayKey);
    setActivePanel("add");
  };

  const handleDayClick = (cellDate: Date, cellKey: string) => {
    setSelectedDateKey((prev) => (prev === cellKey ? null : cellKey));
    if (
      cellDate.getMonth() !== viewMonth.getMonth() ||
      cellDate.getFullYear() !== viewMonth.getFullYear()
    ) {
      setViewMonth(new Date(cellDate.getFullYear(), cellDate.getMonth(), 1));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventDate) return;
    try {
      setSubmitting(true);
      await onCreateEvent({
        title: title.trim(),
        description: description.trim() || undefined,
        eventDate,
        category,
      });
      setTitle("");
      setDescription("");
      setActivePanel("none");
      onToast?.("Event added & matched with your vault!");
    } catch {
      onToast?.("Failed to create event");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncIndex = async () => {
    try {
      setSyncingIndex(true);
      const res = await onBackfillEmbeddings();
      if (res.processed === 0) {
        onToast?.("All bookmarks are already ML-indexed ✨");
      } else {
        onToast?.(`Indexed ${res.updated}/${res.processed} bookmarks for ML recall!`);
      }
    } catch {
      onToast?.("Failed to sync ML index");
    } finally {
      setSyncingIndex(false);
    }
  };

  const handleToggleFestivals = async () => {
    try {
      const next = !syncSettings.syncFestivals;
      const res = await onSaveSyncSettings({ syncFestivals: next });
      onToast?.(
        next
          ? `Indian festivals enabled (${res.festivalCount} upcoming events synced)`
          : "Festival calendar sync turned off"
      );
    } catch {
      onToast?.("Failed to update festival sync");
    }
  };

  const handleSavePersonalIcs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icsUrlInput.trim()) return;
    try {
      const res = await onSaveSyncSettings({ calendarIcsUrl: icsUrlInput.trim() });
      setIcsUrlInput("");
      onToast?.(`Google Calendar synced (${res.personalCount} upcoming events)`);
    } catch {
      onToast?.("Invalid or unreachable .ics URL");
    }
  };

  const handleDisconnectPersonal = async () => {
    try {
      await onSaveSyncSettings({ calendarIcsUrl: "" });
      onToast?.("Personal calendar disconnected");
    } catch {
      onToast?.("Failed to disconnect calendar");
    }
  };

  const handleManualSync = async () => {
    try {
      const res = await onSyncCalendarNow();
      onToast?.(`Synced ${res.personalCount + res.festivalCount} upcoming calendar events`);
    } catch {
      onToast?.("Failed to refresh calendar feed");
    }
  };

  const formatDaysLabel = (days: number) => {
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    return `In ${days}d`;
  };

  if (!open) return null;

  const isCalendarConnected = syncSettings.hasPersonalUrl || syncSettings.syncFestivals;
  const monthLabel = viewMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex justify-end p-2.5 sm:p-3.5 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[390px] h-full rounded-3xl border shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200 ${
          isDark
            ? "bg-[#1b1c1f] border-white/[0.09] text-zinc-100"
            : "bg-white border-gray-200 text-gray-900"
        }`}
      >
        {/* Top Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              width="24"
              height="24"
              src="https://img.icons8.com/parakeet-partial-filled/48/calendar--v2.png"
              alt="calendar"
              className={`w-5 h-5 object-contain shrink-0 ${isDark ? "invert opacity-90" : "opacity-85"}`}
            />
            <h2 className="text-base font-medium tracking-tight truncate">Calendar</h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={syncingIndex}
              onClick={handleSyncIndex}
              className={`h-8 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer border disabled:opacity-50 ${
                isDark
                  ? "bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 border-white/10"
                  : "bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-200"
              }`}
              title="Generate ML vectors for saved bookmarks"
            >
              <span className={syncingIndex ? "animate-spin inline-block" : ""}>⚡</span>
              <span>{syncingIndex ? "Syncing..." : "Sync ML"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs cursor-pointer transition-colors ${
                isDark
                  ? "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
                  : "text-gray-500 hover:text-gray-900 hover:bg-gray-100"
              }`}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 pb-5 flex flex-col gap-4">
          {/* Google Calendar Style "+ Create" Pill + Sync Pill */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleOpenCreate}
              className={`h-11 px-5 rounded-2xl text-sm font-medium flex items-center gap-2.5 transition-all cursor-pointer shadow-sm active:scale-[0.98] ${
                activePanel === "add"
                  ? isDark
                    ? "bg-[#35373e] text-white ring-1 ring-white/15"
                    : "bg-purple-100 text-purple-900"
                  : isDark
                    ? "bg-[#2a2b30] hover:bg-[#34363c] text-zinc-100"
                    : "bg-gray-100 hover:bg-gray-200 text-gray-900"
              }`}
            >
              <span className="text-lg leading-none font-light">+</span>
              <span>Create</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePanel(activePanel === "sync" ? "none" : "sync")}
              className={`h-10 px-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                activePanel === "sync"
                  ? isDark
                    ? "border-sky-400/40 bg-sky-500/10 text-sky-200"
                    : "border-purple-400 bg-purple-50 text-purple-800"
                  : isDark
                    ? "border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-zinc-300"
                    : "border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isCalendarConnected ? "bg-emerald-400" : "bg-zinc-500"
                }`}
              />
              <span>Calendar Sync</span>
            </button>
          </div>

          {/* Mini Month Calendar Grid (matches reference photo) */}
          <div className="pt-1 select-none">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-[13px] font-medium tracking-tight">{monthLabel}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
                  }
                  aria-label="Previous month"
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-colors cursor-pointer ${
                    isDark
                      ? "text-zinc-300 hover:bg-white/[0.08]"
                      : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
                  }
                  aria-label="Next month"
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-colors cursor-pointer ${
                    isDark
                      ? "text-zinc-300 hover:bg-white/[0.08]"
                      : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  ›
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 mb-1.5">
              {WEEKDAYS.map((day, idx) => (
                <div
                  key={`${day}-${idx}`}
                  className={`text-center text-[11px] font-medium ${
                    isDark ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  {day}
                </div>
              ))}
            </div>

            {/* 42-Day Grid */}
            <div className="grid grid-cols-7 gap-y-1">
              {monthCells.map((cell) => {
                const isToday = cell.key === todayKey;
                const isSelected = cell.key === selectedDateKey;
                const hasEvent = eventDateKeys.has(cell.key);

                let cellStyle = isDark
                  ? cell.isCurrentMonth
                    ? "text-zinc-200 hover:bg-white/[0.08]"
                    : "text-zinc-600 hover:bg-white/[0.04]"
                  : cell.isCurrentMonth
                    ? "text-gray-800 hover:bg-gray-100"
                    : "text-gray-400 hover:bg-gray-50";

                if (isToday && isSelected) {
                  cellStyle = isDark
                    ? "bg-[#a8c7fa] text-[#0b2545] font-semibold ring-2 ring-white/40"
                    : "bg-purple-600 text-white font-semibold ring-2 ring-purple-300";
                } else if (isToday) {
                  cellStyle = isDark
                    ? "bg-[#a8c7fa] text-[#0b2545] font-semibold"
                    : "bg-purple-600 text-white font-semibold";
                } else if (isSelected) {
                  cellStyle = isDark
                    ? "bg-[#004a77] text-[#c2e7ff] font-semibold"
                    : "bg-purple-100 text-purple-900 font-semibold";
                }

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => handleDayClick(cell.date, cell.key)}
                    className={`w-8 h-8 mx-auto rounded-full flex items-center justify-center relative text-[11px] transition-colors cursor-pointer ${cellStyle}`}
                  >
                    <span>{cell.date.getDate()}</span>
                    {hasEvent && (
                      <span
                        className={`w-1 h-1 rounded-full absolute bottom-1 ${
                          isToday
                            ? isDark
                              ? "bg-[#0b2545]"
                              : "bg-white"
                            : "bg-purple-400"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expandable Add Event Form */}
          {activePanel === "add" && (
            <form
              onSubmit={handleSubmit}
              className={`p-3.5 rounded-2xl border flex flex-col gap-2.5 animate-in fade-in duration-150 ${
                isDark ? "bg-white/[0.03] border-white/10" : "bg-gray-50 border-gray-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-semibold tracking-wide uppercase ${
                    isDark ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  New Event
                </span>
                <button
                  type="button"
                  onClick={() => setActivePanel("none")}
                  className={`text-[11px] cursor-pointer ${
                    isDark ? "text-zinc-400 hover:text-zinc-200" : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  Cancel
                </button>
              </div>

              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Mom's Birthday, DBMS Exam..."
                className={`w-full px-3 py-2 rounded-xl border text-xs outline-none transition-colors ${
                  isDark
                    ? "bg-[#121316] border-white/10 text-white placeholder:text-zinc-500 focus:border-sky-400/60"
                    : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-purple-500"
                }`}
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs outline-none transition-colors ${
                    isDark
                      ? "bg-[#121316] border-white/10 text-white [color-scheme:dark] focus:border-sky-400/60"
                      : "bg-white border-gray-200 text-gray-900 focus:border-purple-500"
                  }`}
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className={`px-2.5 py-2 rounded-xl border text-xs outline-none transition-colors cursor-pointer ${
                    isDark
                      ? "bg-[#121316] border-white/10 text-white focus:border-sky-400/60"
                      : "bg-white border-gray-200 text-gray-900 focus:border-purple-500"
                  }`}
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.emoji} {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Keywords (optional): normalization, cake recipe, gift"
                className={`w-full px-3 py-2 rounded-xl border text-xs outline-none transition-colors ${
                  isDark
                    ? "bg-[#121316] border-white/10 text-white placeholder:text-zinc-500 focus:border-sky-400/60"
                    : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-purple-500"
                }`}
              />

              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:bg-purple-600/40 disabled:text-white/50 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                {submitting ? "Matching with your vault..." : "Save & Find Bookmarks"}
              </button>
            </form>
          )}

          {/* Expandable Calendar Sync Panel */}
          {activePanel === "sync" && (
            <div
              className={`p-3.5 rounded-2xl border flex flex-col gap-3 animate-in fade-in duration-150 ${
                isDark ? "bg-white/[0.03] border-white/10" : "bg-gray-50 border-gray-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-semibold tracking-wide uppercase ${
                    isDark ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  Google & Festival Sync
                </span>
                {isCalendarConnected && (
                  <button
                    type="button"
                    disabled={syncingCalendar}
                    onClick={handleManualSync}
                    className="text-[11px] text-sky-300 hover:text-sky-200 font-medium cursor-pointer disabled:opacity-50"
                  >
                    {syncingCalendar ? "Syncing..." : "↻ Refresh now"}
                  </button>
                )}
              </div>

              <div
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                  isDark ? "bg-[#121316] border-white/[0.08]" : "bg-white border-gray-200"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium">🪔 Indian Festivals & Holidays</p>
                  <p className={`text-[10px] ${isDark ? "text-zinc-500" : "text-gray-400"}`}>
                    Auto-sync upcoming holidays & festivals
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncingCalendar}
                  onClick={handleToggleFestivals}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                    syncSettings.syncFestivals
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : isDark
                        ? "bg-white/[0.06] hover:bg-white/10 text-zinc-300"
                        : "bg-gray-100 hover:bg-gray-200 text-gray-700"
                  }`}
                >
                  {syncSettings.syncFestivals ? "Enabled" : "Enable"}
                </button>
              </div>

              <form onSubmit={handleSavePersonalIcs} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">📅 Personal Google Calendar (.ics)</span>
                  {syncSettings.hasPersonalUrl && (
                    <button
                      type="button"
                      disabled={syncingCalendar}
                      onClick={handleDisconnectPersonal}
                      className="text-[10px] text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={icsUrlInput}
                    onChange={(e) => setIcsUrlInput(e.target.value)}
                    placeholder={
                      syncSettings.hasPersonalUrl
                        ? "Connected ✓ (paste new URL to replace)"
                        : "https://calendar.google.com/calendar/ical/..."
                    }
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs outline-none transition-colors ${
                      isDark
                        ? "bg-[#121316] border-white/10 text-white placeholder:text-zinc-500 focus:border-sky-400/60"
                        : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-purple-500"
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={syncingCalendar || !icsUrlInput.trim()}
                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:bg-purple-600/40 text-white text-xs font-medium cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                </div>

                <p className={`text-[10px] leading-relaxed ${isDark ? "text-zinc-500" : "text-gray-500"}`}>
                  Google Calendar (desktop) → Settings → your calendar →{" "}
                  <strong>Secret address in iCal format</strong>.
                </p>
              </form>
            </div>
          )}

          {/* Divider */}
          <div className={`border-t ${isDark ? "border-white/[0.07]" : "border-gray-100"}`} />

          {/* Smart Suggestions (Next 15 Days) */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3
                className={`text-[11px] font-semibold uppercase tracking-wider ${
                  isDark ? "text-zinc-400" : "text-gray-500"
                }`}
              >
                {selectedDateKey
                  ? `Events on ${new Date(`${selectedDateKey}T00:00:00`).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}`
                  : "Upcoming Recall · Next 15 Days"}
              </h3>

              <div className="flex items-center gap-2">
                {selectedDateKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey(null)}
                    className="text-[11px] text-sky-300 hover:text-sky-200 cursor-pointer"
                  >
                    Show all
                  </button>
                )}
                {(loading || syncingCalendar) && (
                  <span className="text-[11px] text-purple-400 animate-pulse">
                    {syncingCalendar ? "Syncing..." : "Refreshing..."}
                  </span>
                )}
              </div>
            </div>

            {visibleRecommendations.length === 0 ? (
              <div
                className={`p-4 rounded-2xl border border-dashed text-center text-xs ${
                  isDark
                    ? "border-white/10 text-zinc-400 bg-white/[0.01]"
                    : "border-gray-200 text-gray-500 bg-gray-50/50"
                }`}
              >
                {selectedDateKey
                  ? "No upcoming events on this date."
                  : "No upcoming events in the next 15 days."}
              </div>
            ) : (
              visibleRecommendations.map((rec) => {
                const catEmoji =
                  CATEGORY_OPTIONS.find((c) => c.value === rec.event.category)?.emoji || "📅";
                return (
                  <div
                    key={rec.event._id}
                    className={`rounded-2xl border overflow-hidden ${
                      isDark
                        ? "bg-white/[0.025] border-white/[0.08]"
                        : "bg-white border-gray-200 shadow-xs"
                    }`}
                  >
                    {/* Event Card Header */}
                    <div
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                        rec.suggestedContent.length > 0
                          ? isDark
                            ? "border-b bg-white/[0.02] border-white/[0.06]"
                            : "border-b bg-gray-50/80 border-gray-100"
                          : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm leading-none shrink-0">{catEmoji}</span>
                        <span className="text-[13px] font-medium truncate">{rec.event.title}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            rec.daysUntil === 0
                              ? "bg-emerald-500/15 text-emerald-400"
                              : isDark
                                ? "bg-sky-500/15 text-sky-300"
                                : "bg-purple-500/15 text-purple-600"
                          }`}
                        >
                          {formatDaysLabel(rec.daysUntil)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(rec.event._id)}
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] transition-colors cursor-pointer ${
                            isDark
                              ? "text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                              : "text-gray-400 hover:text-red-500 hover:bg-red-50"
                          }`}
                          title="Delete event"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Suggested Bookmarks List */}
                    {rec.suggestedContent.length > 0 && (
                      <div className={`divide-y ${isDark ? "divide-white/[0.06]" : "divide-gray-100"}`}>
                        {rec.suggestedContent.map((item) => {
                          const meta = getTypeMeta(item.type);
                          const pct = Math.min(99, Math.round(item.score * 100));
                          return (
                            <button
                              key={item._id}
                              type="button"
                              onClick={() => onSelectContent(item)}
                              className={`group w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                isDark ? "hover:bg-white/[0.04]" : "hover:bg-gray-50"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
                                <div className="min-w-0">
                                  <p
                                    className={`text-xs font-medium truncate ${
                                      isDark ? "text-zinc-200 group-hover:text-white" : "text-gray-800"
                                    }`}
                                  >
                                    {item.title}
                                  </p>
                                  <p
                                    className={`text-[10px] ${
                                      isDark ? "text-zinc-500" : "text-gray-400"
                                    }`}
                                  >
                                    {meta.label}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[10px] font-medium tabular-nums ${
                                    isDark ? "text-purple-300/80" : "text-purple-600"
                                  }`}
                                >
                                  {pct}%
                                </span>
                                <span
                                  className={`text-xs opacity-0 group-hover:opacity-100 transition-opacity ${
                                    isDark ? "text-zinc-400" : "text-gray-400"
                                  }`}
                                >
                                  →
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
