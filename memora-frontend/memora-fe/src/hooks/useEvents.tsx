import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";
import { BACKEND_URL } from "../config";

export type EventCategory =
  | "birthday"
  | "festival"
  | "exam"
  | "travel"
  | "work"
  | "shopping"
  | "other";

export interface CalendarEventItem {
  _id: string;
  title: string;
  description?: string;
  eventDate: string;
  category: EventCategory;
  source?: "manual" | "personal_ics" | "festival_ics";
}

export interface SuggestedBookmark {
  _id: string;
  title: string;
  link: string;
  type: string;
  collectionId?: string | null;
  score: number;
}

export interface EventRecommendation {
  event: CalendarEventItem;
  daysUntil: number;
  suggestedContent: SuggestedBookmark[];
}

export interface CalendarSyncSettings {
  hasPersonalUrl: boolean;
  syncFestivals: boolean;
  lastCalendarSyncAt: string | null;
}

const SYNC_COOLDOWN_MS = 60 * 1000;
const BACKGROUND_POLL_MS = 5 * 60 * 1000;

export function useEvents(enabled = true) {
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [recommendations, setRecommendations] = useState<EventRecommendation[]>([]);
  const [syncSettings, setSyncSettings] = useState<CalendarSyncSettings>({
    hasPersonalUrl: false,
    syncFestivals: false,
    lastCalendarSyncAt: null,
  });
  const [loading, setLoading] = useState(false);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const lastSyncAttemptRef = useRef<number>(0);

  const getAuthHeader = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
  });

  const refreshEventsAndRecs = useCallback(async () => {
    if (!enabled) return;
    try {
      setLoading(true);
      const [eventsRes, recsRes, settingsRes] = await Promise.all([
        axios.get(`${BACKEND_URL}/api/v1/events`, getAuthHeader()),
        axios.get(`${BACKEND_URL}/api/v1/events/recommendations?days=15`, getAuthHeader()),
        axios.get(`${BACKEND_URL}/api/v1/events/sync-settings`, getAuthHeader()),
      ]);
      setEvents(eventsRes.data?.events || []);
      setRecommendations(recsRes.data?.recommendations || []);
      if (settingsRes.data) {
        setSyncSettings({
          hasPersonalUrl: Boolean(settingsRes.data.hasPersonalUrl),
          syncFestivals: Boolean(settingsRes.data.syncFestivals),
          lastCalendarSyncAt: settingsRes.data.lastCalendarSyncAt ?? null,
        });
      }
    } catch (err) {
      console.error("Failed to fetch events/recommendations:", err);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const syncCalendarNow = useCallback(async () => {
    try {
      setSyncingCalendar(true);
      const res = await axios.post(`${BACKEND_URL}/api/v1/events/sync`, {}, getAuthHeader());
      await refreshEventsAndRecs();
      return {
        personalCount: res.data?.personalCount ?? 0,
        festivalCount: res.data?.festivalCount ?? 0,
      };
    } finally {
      setSyncingCalendar(false);
    }
  }, [refreshEventsAndRecs]);

  const saveSyncSettings = async (payload: {
    calendarIcsUrl?: string;
    syncFestivals?: boolean;
  }) => {
    try {
      setSyncingCalendar(true);
      const res = await axios.put(`${BACKEND_URL}/api/v1/events/sync-settings`, payload, getAuthHeader());
      if (res.data?.settings) {
        setSyncSettings(res.data.settings);
      }
      await refreshEventsAndRecs();
      return {
        personalCount: res.data?.personalCount ?? 0,
        festivalCount: res.data?.festivalCount ?? 0,
      };
    } finally {
      setSyncingCalendar(false);
    }
  };

  const createEvent = async (payload: {
    title: string;
    description?: string;
    eventDate: string;
    category: EventCategory;
  }) => {
    await axios.post(`${BACKEND_URL}/api/v1/events`, payload, getAuthHeader());
    await refreshEventsAndRecs();
  };

  const deleteEvent = async (id: string) => {
    await axios.delete(`${BACKEND_URL}/api/v1/events/${id}`, getAuthHeader());
    await refreshEventsAndRecs();
  };

  const backfillEmbeddings = async (): Promise<{ processed: number; updated: number }> => {
    const res = await axios.post(`${BACKEND_URL}/api/v1/content/backfill-embeddings`, {}, getAuthHeader());
    await refreshEventsAndRecs();
    return {
      processed: res.data?.processed ?? 0,
      updated: res.data?.updated ?? 0,
    };
  };

  const syncIfStale = useCallback(async () => {
    if (!enabled || syncingCalendar) return;
    if (!syncSettings.hasPersonalUrl && !syncSettings.syncFestivals) return;

    const lastServerSyncMs = syncSettings.lastCalendarSyncAt
      ? new Date(syncSettings.lastCalendarSyncAt).getTime()
      : 0;
    const mostRecent = Math.max(lastSyncAttemptRef.current, lastServerSyncMs);
    if (Date.now() - mostRecent < SYNC_COOLDOWN_MS) return;

    lastSyncAttemptRef.current = Date.now();
    try {
      await syncCalendarNow();
    } catch {
      // silent background sync
    }
  }, [enabled, syncingCalendar, syncSettings.hasPersonalUrl, syncSettings.syncFestivals, syncSettings.lastCalendarSyncAt, syncCalendarNow]);

  useEffect(() => {
    refreshEventsAndRecs();
  }, [refreshEventsAndRecs]);

  // Auto-sync on load, tab return, and every 5 minutes while visible
  useEffect(() => {
    if (!enabled) return;
    if (!syncSettings.hasPersonalUrl && !syncSettings.syncFestivals) return;

    syncIfStale();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncIfStale();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        syncIfStale();
      }
    }, BACKGROUND_POLL_MS);

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [enabled, syncSettings.hasPersonalUrl, syncSettings.syncFestivals, syncIfStale]);

  return {
    events,
    recommendations,
    syncSettings,
    loading,
    syncingCalendar,
    refreshEventsAndRecs,
    createEvent,
    deleteEvent,
    backfillEmbeddings,
    saveSyncSettings,
    syncCalendarNow,
    syncIfStale,
  };
}
