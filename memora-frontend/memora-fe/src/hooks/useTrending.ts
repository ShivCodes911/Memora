import { useEffect, useState } from "react";
import axios from "axios";
import { BACKEND_URL } from "../config";

export interface TrendingItem {
  id: string;
  title: string;
  url: string;
  source: string;
  type: "article" | "video" | "image" | "reddit";
  thumbnail?: string;
  score?: string;
  publishedAt?: string;
}

export interface TrendingSection {
  key: string;
  topic: string;
  emoji: string;
  sourceName: string;
  sourceUrl: string;
  items: TrendingItem[];
  error: string | null;
}

function requestTrending() {
  return axios
    .get<{ sections?: TrendingSection[] }>(`${BACKEND_URL}/api/v1/trending`)
    .then((response) => response.data.sections ?? []);
}

export function useTrending() {
  const [sections, setSections] = useState<TrendingSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // first load: state is set in the promise callbacks, not directly in the effect
  useEffect(() => {
    let cancelled = false;
    requestTrending()
      .then((list) => { if (!cancelled) setSections(list); })
      .catch(() => { if (!cancelled) setError("Couldn't load trending topics right now."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => {
      cancelled = true;
    };
  }, []);

  // refresh button: ask the backend again (it serves its 30 min cache)
  const refresh = () => {
    setLoading(true);
    setError(null);
    requestTrending()
      .then(setSections)
      .catch(() => setError("Couldn't load trending topics right now."))
      .finally(() => setLoading(false));
  };

  return { sections, loading, error, refresh };
}
