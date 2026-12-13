import { useEffect, useMemo, useRef, useState } from "react";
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

const CATEGORY_OPTIONS: { value: EventCategory; label: string }[] = [
  { value: "birthday", label: "Birthday" },
  { value: "festival", label: "Festival" },
  { value: "exam", label: "Exam / Study" },
  { value: "travel", label: "Travel" },
  { value: "work", label: "Work / Meeting" },
  { value: "shopping", label: "Shopping / Gift" },
  { value: "other", label: "Other" },
];

interface EventIconMeta {
  src: string;
  alt: string;
  colored?: boolean;
  tiltClass?: string;
}

const EVENT_ICONS = {
  christmas: {
    src: "https://img.icons8.com/ios-glyphs/30/christmas-tree--v1.png",
    alt: "Christmas",
  },
  holi: {
    src: "https://img.icons8.com/external-icongeek26-linear-colour-icongeek26/64/external-kumkuma-india-icongeek26-linear-colour-icongeek26.png",
    alt: "Holi",
    colored: true,
  },
  diwali: {
    src: "https://img.icons8.com/ios-glyphs/30/diya-lamp.png",
    alt: "Diwali",
  },
  birthday: {
    src: "https://img.icons8.com/ios-filled/50/birthday-cake.png",
    alt: "Birthday",
  },
  travel: {
    src: "https://img.icons8.com/ios-glyphs/30/airplane-mode-on.png",
    alt: "Travel",
    tiltClass: "rotate-[-35deg]",
  },
  exam: {
    src: "https://img.icons8.com/forma-light-filled/24/test-partial-passed--v2.png",
    alt: "Exam",
  },
  meeting: {
    src: "https://img.icons8.com/fluency-systems-regular/48/meeting-room.png",
    alt: "Meeting",
  },
  festival: {
    src: "https://img.icons8.com/forma-thin-filled/24/festival.png",
    alt: "Festival",
  },
  default: {
    src: "https://img.icons8.com/fluency-systems-regular/48/calendar--v1.png",
    alt: "Event",
  },
} satisfies Record<string, EventIconMeta>;

const getEventIconMeta = (title: string, category: EventCategory): EventIconMeta => {
  const lower = title.toLowerCase();

  if (/\b(christmas|xmas)\b/.test(lower)) return EVENT_ICONS.christmas;
  if (/\bholi\b/.test(lower)) return EVENT_ICONS.holi;
  if (/\b(diwali|deepavali)\b/.test(lower)) return EVENT_ICONS.diwali;

  if (category === "birthday" || /\b(birthday|bday|b'day)\b/.test(lower)) return EVENT_ICONS.birthday;
  if (category === "travel" || /\b(trip|travel|vacation|flight|hotel|tour)\b/.test(lower)) return EVENT_ICONS.travel;
  if (category === "exam" || /\b(exam|test|quiz|viva|midsem|endsem|study|revision)\b/.test(lower)) return EVENT_ICONS.exam;
  if (category === "work" || /\b(meeting|standup|interview|call|sync|office|presentation)\b/.test(lower)) return EVENT_ICONS.meeting;
  if (category === "festival") return EVENT_ICONS.festival;

  return EVENT_ICONS.default;
};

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

const EVENT_DOT_COLORS = [
  "#6366f1", // indigo
  "#f59e0b", // amber
  "#f97316", // coral
  "#10b981", // emerald
  "#ec4899", // pink
  "#38bdf8", // sky
];

const getTypeLabel = (type: string) => {
  switch (type) {
    case "pdf":
      return "PDF";
    case "youtube":
    case "video":
      return "Video";
    case "twitter":
      return "Post";
    default:
      return "Link";
  }
};

function ContentTypeIcon({ type }: { type: string }) {
  switch (type) {
    case "pdf":
      return (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      );
    case "youtube":
    case "video":
      return (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <polygon points="6 4 20 12 6 20 6 4" />
        </svg>
      );
    case "twitter":
      return (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    default:
      return (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
  }
}

function MatchRing({ pct }: { pct: number }) {
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const stroke = pct >= 55 ? "#818cf8" : "#f59e0b";

  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90 shrink-0" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="opacity-15"
      />
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}

const formatLastSynced = (iso: string | null) => {
  if (!iso) return "Not synced yet";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

function GoogleCalendarIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" className="shrink-0" aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="5" fill="#FFFFFF" />
      <path d="M4 9a5 5 0 0 1 5-5h14v6H4V9Z" fill="#4285F4" />
      <path d="M23 4h1a4 4 0 0 1 4 4v2h-5V4Z" fill="#1A73E8" />
      <path d="M23 10h5v13h-5V10Z" fill="#FBBC04" />
      <path d="M9 23h14v5H9v-5Z" fill="#34A853" />
      <path d="M4 10h5v13H4V10Z" fill="#4285F4" />
      <path d="M4 23h5v5a5 5 0 0 1-5-5Z" fill="#188038" />
      <path d="M23 23h5l-5 5v-5Z" fill="#EA4335" />
      <text
        x="16"
        y="20.2"
        textAnchor="middle"
        fontSize="10.5"
        fontWeight="700"
        fill="#1E293B"
        fontFamily="Inter, system-ui, sans-serif"
      >
        31
      </text>
    </svg>
  );
}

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
  const icsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activePanel === "sync") {
      const timer = window.setTimeout(() => icsInputRef.current?.focus(), 180);
      return () => window.clearTimeout(timer);
    }
  }, [activePanel]);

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

  const { eventColorById, dateDotColorMap } = useMemo(() => {
    const byId = new Map<string, string>();
    const byDate = new Map<string, string>();
    recommendations.forEach((rec, idx) => {
      const color = EVENT_DOT_COLORS[idx % EVENT_DOT_COLORS.length]!;
      byId.set(rec.event._id, color);
      const dateKey = toDateKey(new Date(rec.event.eventDate));
      if (!byDate.has(dateKey)) {
        byDate.set(dateKey, color);
      }
    });
    return { eventColorById: byId, dateDotColorMap: byDate };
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

  const isCalendarConnected = syncSettings.hasPersonalUrl;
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
        className={`w-full max-w-[410px] h-full rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? "bg-[#111216] border-white/[0.08] text-zinc-100"
            : "bg-white border-gray-200 text-gray-900"
        }`}
      >
        {/* Top Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              width="24"
              height="24"
              src="https://img.icons8.com/fluency-systems-regular/48/calendar--v1.png"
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

          {/* Top Area: Smoothly animated swap between Personal Google Calendar Sync & Date Grid */}
          <div className="flex flex-col">
            <div
              aria-hidden={activePanel !== "sync"}
              className={`grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activePanel === "sync"
                  ? "grid-rows-[1fr] opacity-100 translate-y-0"
                  : "grid-rows-[0fr] opacity-0 -translate-y-3 pointer-events-none"
              }`}
            >
              <div className="overflow-hidden">
                <div
                  className={`rounded-2xl border overflow-hidden ${
                    isDark ? "bg-[#16171b] border-white/[0.08]" : "bg-white border-gray-200 shadow-xs"
                  }`}
                >
                  {/* Card Header */}
                  <div
                    className={`px-3.5 py-3 flex items-center justify-between gap-2 border-b ${
                      isDark ? "border-white/[0.06]" : "border-gray-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GoogleCalendarIcon />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold tracking-tight truncate">
                          Google Calendar
                        </p>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border leading-none ${
                              isDark
                                ? "bg-white/[0.04] border-white/[0.08] text-zinc-400"
                                : "bg-gray-100 border-gray-200 text-gray-600"
                            }`}
                          >
                            .ics
                          </span>
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full border flex items-center gap-1 leading-none ${
                              syncSettings.hasPersonalUrl
                                ? isDark
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : isDark
                                  ? "bg-white/[0.04] text-zinc-400 border-white/[0.08]"
                                  : "bg-gray-100 text-gray-500 border-gray-200"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                syncSettings.hasPersonalUrl ? "bg-emerald-400" : "bg-zinc-500"
                              }`}
                            />
                            <span>{syncSettings.hasPersonalUrl ? "Connected" : "Not connected"}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        tabIndex={activePanel === "sync" ? 0 : -1}
                        disabled={syncingCalendar}
                        onClick={handleManualSync}
                        className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                          isDark
                            ? "bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.1] text-zinc-200"
                            : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-700"
                        }`}
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={syncingCalendar ? "animate-spin" : ""}
                          aria-hidden="true"
                        >
                          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                          <path d="M3 3v5h5" />
                          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                          <path d="M16 16h5v5" />
                        </svg>
                        <span>{syncingCalendar ? "Syncing" : "Refresh"}</span>
                      </button>

                      <button
                        type="button"
                        tabIndex={activePanel === "sync" ? 0 : -1}
                        onClick={() => setActivePanel("none")}
                        aria-label="Close sync panel"
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                          isDark
                            ? "bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.1] text-zinc-400 hover:text-zinc-200"
                            : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-500 hover:text-gray-800"
                        }`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Body: Secret iCal Address Form */}
                  <form onSubmit={handleSavePersonalIcs} className="p-3.5 flex flex-col gap-2.5">
                    <label
                      htmlFor="personal-ics-url"
                      className={`text-xs font-medium ${isDark ? "text-zinc-200" : "text-gray-800"}`}
                    >
                      Secret iCal Address
                    </label>

                    <div className="flex gap-1.5 items-center">
                      <div className="relative flex-1 min-w-0">
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={`absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                            isDark ? "text-zinc-500" : "text-gray-400"
                          }`}
                          aria-hidden="true"
                        >
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        <input
                          id="personal-ics-url"
                          ref={icsInputRef}
                          type="url"
                          tabIndex={activePanel === "sync" ? 0 : -1}
                          value={icsUrlInput}
                          onChange={(e) => setIcsUrlInput(e.target.value)}
                          placeholder="https://calendar.google.com/calendar/ical/..."
                          className={`w-full pl-8 pr-7 py-2 rounded-xl border text-xs outline-none transition-colors ${
                            isDark
                              ? "bg-[#111216] border-white/10 text-white placeholder:text-zinc-500 focus:border-indigo-400/70"
                              : "bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-purple-500"
                          }`}
                        />
                        {syncSettings.hasPersonalUrl && !icsUrlInput && (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-400 pointer-events-none"
                            aria-hidden="true"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </div>

                      <button
                        type="submit"
                        tabIndex={activePanel === "sync" ? 0 : -1}
                        disabled={syncingCalendar || !icsUrlInput.trim()}
                        className="px-3.5 py-2 rounded-xl bg-[#5b5bf6] hover:bg-[#4f46e5] disabled:bg-[#5b5bf6]/40 disabled:text-white/60 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </div>

                    <p className={`text-[10px] leading-relaxed ${isDark ? "text-zinc-500" : "text-gray-500"}`}>
                      Google Calendar (desktop) → Settings → your calendar →{" "}
                      <strong className={isDark ? "text-zinc-300" : "text-gray-700"}>
                        Secret address in iCal format
                      </strong>
                    </p>
                  </form>

                  {/* Footer: Last Synced + Disconnect */}
                  <div
                    className={`px-3.5 py-2.5 border-t flex items-center justify-between gap-2 ${
                      isDark ? "border-white/[0.06]" : "border-gray-100"
                    }`}
                  >
                    <span className={`text-[11px] ${isDark ? "text-zinc-500" : "text-gray-500"}`}>
                      Last synced: {formatLastSynced(syncSettings.lastCalendarSyncAt)}
                    </span>

                    {syncSettings.hasPersonalUrl && (
                      <button
                        type="button"
                        tabIndex={activePanel === "sync" ? 0 : -1}
                        disabled={syncingCalendar}
                        onClick={handleDisconnectPersonal}
                        className="text-[11px] font-medium text-red-400 hover:text-red-300 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Disconnect calendar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div
              aria-hidden={activePanel === "sync"}
              className={`grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activePanel !== "sync"
                  ? "grid-rows-[1fr] opacity-100 translate-y-0"
                  : "grid-rows-[0fr] opacity-0 -translate-y-2 pointer-events-none"
              }`}
            >
              <div
                className={`overflow-hidden select-none rounded-2xl border p-3.5 ${
                  isDark ? "bg-[#16171b] border-white/[0.08]" : "bg-gray-50/70 border-gray-200"
                }`}
              >
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-[13px] font-semibold tracking-tight">{monthLabel}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      tabIndex={activePanel === "sync" ? -1 : 0}
                      onClick={() =>
                        setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
                      }
                      aria-label="Previous month"
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-colors cursor-pointer ${
                        isDark
                          ? "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
                          : "text-gray-600 hover:bg-gray-200/70"
                      }`}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      tabIndex={activePanel === "sync" ? -1 : 0}
                      onClick={() =>
                        setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
                      }
                      aria-label="Next month"
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs transition-colors cursor-pointer ${
                        isDark
                          ? "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
                          : "text-gray-600 hover:bg-gray-200/70"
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
                      className={`text-center text-[10px] font-medium ${
                        isDark ? "text-zinc-500" : "text-gray-500"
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
                    const dotColor = dateDotColorMap.get(cell.key);

                    let cellStyle = isDark
                      ? cell.isCurrentMonth
                        ? "text-zinc-200 hover:bg-white/[0.07]"
                        : "text-zinc-600 hover:bg-white/[0.04]"
                      : cell.isCurrentMonth
                        ? "text-gray-800 hover:bg-gray-200/60"
                        : "text-gray-400 hover:bg-gray-100";

                    if (isToday && isSelected) {
                      cellStyle =
                        "bg-[#5b5bf6] text-white font-semibold shadow-[0_0_14px_rgba(91,91,246,0.55)] ring-2 ring-white/40";
                    } else if (isToday) {
                      cellStyle =
                        "bg-[#5b5bf6] text-white font-semibold shadow-[0_0_14px_rgba(91,91,246,0.55)]";
                    } else if (isSelected) {
                      cellStyle = isDark
                        ? "bg-indigo-500/25 text-indigo-200 font-semibold ring-1 ring-indigo-400/50"
                        : "bg-purple-100 text-purple-900 font-semibold";
                    }

                    return (
                      <button
                        key={cell.key}
                        type="button"
                        tabIndex={activePanel === "sync" ? -1 : 0}
                        onClick={() => handleDayClick(cell.date, cell.key)}
                        className={`w-8 h-8 mx-auto rounded-full flex items-center justify-center relative text-[11px] transition-colors cursor-pointer ${cellStyle}`}
                      >
                        <span>{cell.date.getDate()}</span>
                        {dotColor && (
                          <span
                            className="w-1 h-1 rounded-full absolute bottom-1"
                            style={{ backgroundColor: isToday ? "#ffffff" : dotColor }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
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
                      {c.label}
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
              <div className="relative pl-5 flex flex-col gap-2.5">
                {/* Continuous Vertical Timeline Rail */}
                <div
                  className={`absolute left-[6px] top-4 bottom-4 w-px ${
                    isDark ? "bg-white/[0.08]" : "bg-gray-200"
                  }`}
                />

                {visibleRecommendations.map((rec) => {
                  const eventIcon = getEventIconMeta(rec.event.title, rec.event.category);
                  const dotColor = eventColorById.get(rec.event._id) ?? "#6366f1";

                  return (
                    <div key={rec.event._id} className="relative">
                      {/* Matching Timeline Dot */}
                      <span
                        className={`w-2.5 h-2.5 rounded-full absolute -left-[18px] top-[15px] ring-4 ${
                          isDark ? "ring-[#111216]" : "ring-white"
                        }`}
                        style={{ backgroundColor: dotColor }}
                      />

                      <div
                        className={`rounded-xl border overflow-hidden ${
                          isDark
                            ? "bg-[#16171b] border-white/[0.08]"
                            : "bg-white border-gray-200 shadow-xs"
                        }`}
                      >
                        {/* Event Card Header */}
                        <div
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            rec.suggestedContent.length > 0
                              ? isDark
                                ? "border-b border-white/[0.06]"
                                : "border-b border-gray-100"
                              : ""
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              width="16"
                              height="16"
                              src={eventIcon.src}
                              alt={eventIcon.alt}
                              className={`w-4 h-4 object-contain shrink-0 ${eventIcon.tiltClass ?? ""} ${
                                eventIcon.colored
                                  ? "opacity-95"
                                  : isDark
                                    ? "invert opacity-90"
                                    : "opacity-85"
                              }`}
                            />
                            <span className="text-[13px] font-medium truncate">{rec.event.title}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-md border ${
                                rec.daysUntil === 0
                                  ? isDark
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : isDark
                                    ? "bg-white/[0.03] text-zinc-400 border-white/[0.08]"
                                    : "bg-gray-50 text-gray-600 border-gray-200"
                              }`}
                            >
                              {formatDaysLabel(rec.daysUntil)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteEvent(rec.event._id)}
                              className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] transition-colors cursor-pointer ${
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

                        {/* Suggested Bookmarks List with Tree Connectors & Progress Rings */}
                        {rec.suggestedContent.length > 0 && (
                          <div className="pl-4 pr-2 py-1.5 flex flex-col">
                            {rec.suggestedContent.map((item, itemIdx) => {
                              const typeLabel = getTypeLabel(item.type);
                              const pct = Math.min(99, Math.round(item.score * 100));
                              const isLast = itemIdx === rec.suggestedContent.length - 1;
                              return (
                                <button
                                  key={item._id}
                                  type="button"
                                  onClick={() => onSelectContent(item)}
                                  className={`group relative w-full text-left pl-4 pr-1.5 py-2 flex items-center justify-between gap-2.5 rounded-lg transition-colors cursor-pointer ${
                                    isDark ? "hover:bg-white/[0.04]" : "hover:bg-gray-50"
                                  }`}
                                >
                                  {/* Tree L-Connector */}
                                  <span
                                    className={`absolute left-0 top-0 w-px ${
                                      isLast ? "h-1/2" : "h-full"
                                    } ${isDark ? "bg-white/[0.12]" : "bg-gray-200"}`}
                                  />
                                  <span
                                    className={`absolute left-0 top-1/2 w-2.5 h-px ${
                                      isDark ? "bg-white/[0.12]" : "bg-gray-200"
                                    }`}
                                  />

                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-xs font-medium truncate ${
                                        isDark ? "text-zinc-200 group-hover:text-white" : "text-gray-800"
                                      }`}
                                    >
                                      {item.title}
                                    </p>
                                    <p
                                      className={`text-[10px] flex items-center gap-1 mt-0.5 ${
                                        isDark ? "text-zinc-500" : "text-gray-400"
                                      }`}
                                    >
                                      <ContentTypeIcon type={item.type} />
                                      <span>{typeLabel}</span>
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <MatchRing pct={pct} />
                                    <span
                                      className={`text-[11px] font-medium tabular-nums ${
                                        pct >= 55
                                          ? isDark
                                            ? "text-indigo-300"
                                            : "text-indigo-600"
                                          : isDark
                                            ? "text-amber-300"
                                            : "text-amber-600"
                                      }`}
                                    >
                                      {pct}%
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
