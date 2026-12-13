import axios from "axios";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BACKEND_URL } from "../config";
import type { Reminder } from "../types/reminder";

const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });

export function useReminders() {
  const [reminders, setReminders] = useState<Reminder[]>([]);

  // load once; state is set in the promise callback, not directly in the effect
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${BACKEND_URL}/api/v1/reminders`, authHeader())
      .then((response) => {
        if (!cancelled) setReminders(response.data?.reminders ?? []);
      })
      .catch((err) => console.error("Failed to fetch reminders:", err));
    return () => {
      cancelled = true;
    };
  }, []);

  // set or replace the reminder on one note
  const setReminder = useCallback(async (contentId: string, days: number, note: string) => {
    const response = await axios.post(`${BACKEND_URL}/api/v1/reminders`, { contentId, days, note }, authHeader());
    const saved: Reminder = response.data.reminder;
    setReminders((prev) => [...prev.filter((r) => r.contentId !== contentId), saved]);
  }, []);

  const cancelReminder = useCallback(async (reminderId: string) => {
    await axios.delete(`${BACKEND_URL}/api/v1/reminders/${reminderId}`, authHeader());
    setReminders((prev) => prev.filter((r) => r._id !== reminderId));
  }, []);

  // quick lookup for each card: contentId → reminder
  const reminderByContent = useMemo(() => new Map(reminders.map((r) => [r.contentId, r])), [reminders]);

  return { reminderByContent, setReminder, cancelReminder };
}
