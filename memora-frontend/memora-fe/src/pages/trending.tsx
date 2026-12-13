import { useEffect, useState } from "react";
import type { ContentType } from "../types/content";
import type { ContentPrefill } from "../components/ui/createContentModel";
import { useTrending, type TrendingItem, type TrendingSection } from "../hooks/useTrending";

interface TrendingPageProps {
  isDark: boolean;
  sidebarOpen: boolean;
  onSave: (prefill: ContentPrefill) => void;
}

// trending type → Memora type: videos are YouTube links (YouTube card),
// NASA links are web pages, so they save as articles
const TYPE_MAP: Record<TrendingItem["type"], ContentType> = {
  article: "article",
  video: "youtube",
  image: "article",
  reddit: "reddit",
};

// the dashboard opens the Add memory popup with these filled in
type OnSave = (prefill: ContentPrefill) => void;

function TrendingCard({ item, isDark, onSave }: { item: TrendingItem; isDark: boolean; onSave: OnSave }) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`w-full h-full min-w-0 flex flex-col rounded-xl border overflow-hidden transition-colors ${
        isDark ? "bg-[#1e1d1b] border-white/10 hover:border-purple-500/40" : "bg-white border-gray-200 hover:border-purple-300 shadow-sm"
      }`}
    >
      {item.thumbnail && !imgFailed && (
        <img
          src={item.thumbnail}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-28 object-cover rounded-t-xl"
        />
      )}
      <div className="flex flex-col gap-2 p-3 flex-1">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          title={item.title}
          className={`text-xs font-semibold line-clamp-2 hover:underline ${isDark ? "text-gray-100" : "text-gray-900"}`}
        >
          {item.title}
        </a>
        <div className={`mt-auto flex items-center gap-1.5 text-[10px] ${isDark ? "text-gray-500" : "text-gray-400"}`}>
          <span className={`px-1.5 py-0.5 rounded-md font-medium truncate max-w-[60%] ${isDark ? "bg-white/5 text-gray-300" : "bg-gray-100 text-gray-600"}`}>
            {item.source}
          </span>
          {item.score && <span className="truncate">{item.score}</span>}
        </div>
        <button
          type="button"
          onClick={() => onSave({ link: item.url, title: item.title, type: TYPE_MAP[item.type] })}
          className="w-full py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold transition-colors cursor-pointer"
        >
          + Save to Vault
        </button>
      </div>
    </div>
  );
}

function SkeletonCard({ isDark }: { isDark: boolean }) {
  const bar = isDark ? "bg-white/10" : "bg-gray-200";
  return (
    <div className={`w-full rounded-xl border overflow-hidden animate-pulse ${isDark ? "bg-[#1e1d1b] border-white/10" : "bg-white border-gray-200"}`}>
      <div className={`h-28 ${isDark ? "bg-white/5" : "bg-gray-100"}`} />
      <div className="p-3 flex flex-col gap-2">
        <div className={`h-3 rounded ${bar}`} />
        <div className={`h-3 w-2/3 rounded ${bar}`} />
        <div className={`h-2.5 w-1/3 rounded mt-2 ${bar}`} />
        <div className={`h-7 rounded-lg mt-1 ${bar}`} />
      </div>
    </div>
  );
}

const MAX_COUNT = 24; // posts per section, all in the carousel from the start

function TrendingRow({ section, isDark, cols, onSave }: { section: TrendingSection; isDark: boolean; cols: number; onSave: OnSave }) {
  const [page, setPage] = useState(0);
  const muted = isDark ? "text-gray-500" : "text-gray-400";

  // one carousel page = 2 rows of cards (24 posts → 4 pages with 3 columns)
  const pageSize = cols * 2;
  const visible = section.items.slice(0, MAX_COUNT);
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  // opening the sidebar can shrink the page count, so keep the page in range
  const currentPage = Math.min(page, pageCount - 1);
  const pages = Array.from({ length: pageCount }, (_, i) => visible.slice(i * pageSize, (i + 1) * pageSize));

  const arrow = `w-7 h-7 rounded-lg border text-sm font-bold flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default ${
    isDark ? "border-white/10 text-gray-200 hover:bg-white/5" : "border-gray-200 text-gray-700 hover:bg-gray-50"
  }`;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3 min-w-0">
          <h2 className={`text-base font-bold ${isDark ? "text-gray-100" : "text-gray-900"}`}>
            {section.emoji} {section.topic}
          </h2>
          <a href={section.sourceUrl} target="_blank" rel="noopener noreferrer" className={`text-[11px] hover:underline ${muted}`}>
            via {section.sourceName}
          </a>
        </div>
        {pageCount > 1 && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0} className={arrow} aria-label="Previous">‹</button>
            <span className={`text-[11px] tabular-nums ${muted}`}>{currentPage + 1}/{pageCount}</span>
            <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount - 1} className={arrow} aria-label="Next">›</button>
          </div>
        )}
      </div>

      {section.error ? (
        <div className={`rounded-xl border px-4 py-6 text-xs ${isDark ? "border-white/10 bg-white/[0.02] text-gray-400" : "border-gray-200 bg-gray-50 text-gray-500"}`}>
          {section.error}
        </div>
      ) : section.items.length === 0 ? (
        <p className={`text-xs ${muted}`}>Nothing trending here right now.</p>
      ) : (
        // carousel: every page sits side by side, the track slides one page width at a time
        <div className="overflow-hidden">
            <div className="flex transition-transform duration-500 ease-out" style={{ transform: `translateX(-${currentPage * 100}%)` }}>
              {pages.map((items, i) => (
                <div
                  key={i}
                  inert={i !== currentPage}
                  className="w-full shrink-0 grid gap-4 content-start"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                >
                  {items.map((item) => <TrendingCard key={item.id} item={item} isDark={isDark} onSave={onSave} />)}
                </div>
              ))}
            </div>
          </div>
      )}
    </section>
  );
}

// 3 cards a row with the sidebar open, 4 with it closed; fewer on small screens
function useTrendingCols(sidebarOpen: boolean) {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  if (width < 640) return 1;
  if (width < 1024) return 2;
  return sidebarOpen ? 3 : 4;
}

export function TrendingPage({ isDark, sidebarOpen, onSave }: TrendingPageProps) {
  const { sections, loading, error, refresh } = useTrending();
  const cols = useTrendingCols(sidebarOpen);

  return (
    <div className="w-full flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className={`text-2xl sm:text-3xl font-bold ${isDark ? "text-white" : "text-gray-900"}`}>🔥 Trending</h1>
          <p className={`mt-1 text-sm ${isDark ? "text-gray-400" : "text-gray-500"}`}>What the internet is talking about right now</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
            isDark ? "border-white/10 text-gray-200 hover:bg-white/5" : "border-gray-200 text-gray-700 hover:bg-gray-50"
          }`}
        >
          <svg className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Refresh
        </button>
      </div>

      {error ? (
        <div className={`rounded-xl border px-4 py-6 text-xs ${isDark ? "border-white/10 text-gray-400" : "border-gray-200 text-gray-500"}`}>{error}</div>
      ) : loading && sections.length === 0 ? (
        // first load: 3 placeholder sections of 2 rows each
        Array.from({ length: 3 }, (_, s) => (
          <div key={s} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols * 2 }, (_, i) => <SkeletonCard key={i} isDark={isDark} />)}
          </div>
        ))
      ) : (
        sections.map((section) => <TrendingRow key={section.key} section={section} isDark={isDark} cols={cols} onSave={onSave} />)
      )}
    </div>
  );
}
