import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import type { Content } from "../types/content";
import axios from "axios";
import { BACKEND_URL } from "../config";
import { Card } from "../components/ui/Card";
import { Toast } from "../components/ui/Toast";
import { CollectionIcon, DEFAULT_COLLECTION_ICON } from "../components/collections/CollectionIcon";

interface SharedCollectionResponse {
  username: string;
  collection: {
    _id?: string;
    title: string;
    icon: string;
    userId?: string;
  };
  content: Content[];
}

export function SharedCollectionPage() {
  const { shareHash } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<SharedCollectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const [activeTab, setActiveTab] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const token = localStorage.getItem("token");
  const isLoggedIn = !!token;

  // Check logged-in user identity to detect if current user is owner
  useEffect(() => {
    if (!token) {
      setCurrentUser(null);
      return;
    }
    axios
      .get(`${BACKEND_URL}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        setCurrentUser(res.data?.user?.username || null);
      })
      .catch(() => {
        setCurrentUser(null);
      });
  }, [token]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    if (!shareHash) return;
    setLoading(true);
    axios
      .get(`${BACKEND_URL}/api/v1/collections/share/${shareHash}`)
      .then((result) => {
        setData(result.data?.data);
      })
      .catch((err) => {
        setError(err?.response?.data?.message || "Collection not found or sharing has been disabled.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [shareHash]);

  const copyShareUrl = async () => {
    await navigator.clipboard.writeText(window.location.href);
    showToast("Collection link copied to clipboard! 📋");
  };

  const handleSaveCollection = async () => {
    if (!isLoggedIn) {
      navigate(`/signin?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    try {
      setIsSaving(true);
      const res = await axios.post(
        `${BACKEND_URL}/api/v1/collections/save/${shareHash}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      setIsSaved(true);
      showToast(res.data?.message || "Collection saved to your vault! 🎉");
    } catch (err: any) {
      if (err?.response?.status === 401) {
        navigate(`/signin?redirect=${encodeURIComponent(window.location.pathname)}`);
      } else {
        showToast(err?.response?.data?.message || "Failed to save collection");
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-zinc-400 font-sans">
        <div className="flex flex-col items-center gap-3 animate-pulse">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-400 flex items-center justify-center p-2 shadow-inner">
            <CollectionIcon icon={DEFAULT_COLLECTION_ICON} className="w-8 h-8" />
          </div>
          <span className="text-xs font-medium">Loading Shared Collection...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center p-4 font-sans text-zinc-100">
        <div className="bg-[#18181b] border border-zinc-800 p-8 rounded-3xl text-center max-w-md shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-white">Private or Expired Collection</h2>
          <p className="text-xs text-zinc-400 mt-2 mb-6">
            {error || "This collection is either private or the link has expired."}
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700 transition-colors"
          >
            Go to Memora Home
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(
    currentUser && data && currentUser.toLowerCase() === data.username.toLowerCase()
  );

  const contents = data.content || [];
  const youtubeCount = contents.filter((c) => c.type === "youtube" || c.type === "video").length;
  const twitterCount = contents.filter((c) => c.type === "twitter").length;
  const pdfCount = contents.filter((c) => c.type === "pdf").length;
  const articleCount = contents.filter(
    (c) => c.type !== "youtube" && c.type !== "video" && c.type !== "twitter" && c.type !== "pdf"
  ).length;

  const filterTabs = [
    { id: "all", label: "All", count: contents.length },
    { id: "video", label: "Videos", count: youtubeCount },
    { id: "twitter", label: "Tweets", count: twitterCount },
    { id: "pdf", label: "PDFs", count: pdfCount },
    { id: "article", label: "Articles", count: articleCount },
  ].filter((tab) => tab.id === "all" || tab.count > 0);

  const filteredContents = contents.filter((item) => {
    if (activeTab === "video" && item.type !== "youtube" && item.type !== "video") return false;
    if (activeTab === "twitter" && item.type !== "twitter") return false;
    if (activeTab === "pdf" && item.type !== "pdf") return false;
    if (activeTab === "article" && (item.type === "youtube" || item.type === "video" || item.type === "twitter" || item.type === "pdf")) return false;

    if (searchQuery.trim() !== "") {
      const q = searchQuery.toLowerCase();
      return item.title?.toLowerCase().includes(q) || item.link?.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-zinc-100 font-sans flex flex-col relative">
      <Toast message={toastMessage} onClose={() => setToastMessage(null)} />

      {/* Single Clean Sticky Header */}
      <header className="border-b border-white/[0.06] bg-[#0d0d10]/85 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          {/* Left: Collection Identity */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center p-2 shrink-0 shadow-inner">
              <CollectionIcon icon={data.collection.icon} className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                  {data.collection.title}
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.05] text-zinc-300 border border-white/[0.08]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>{contents.length} {contents.length === 1 ? "item" : "items"}</span>
                </span>
                {isOwner && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    Yours
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                Curated by <span className="text-zinc-200 font-medium">@{data.username}</span>
              </p>
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={copyShareUrl}
              className="px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 hover:text-white text-xs font-medium border border-white/[0.08] transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span>Copy link</span>
            </button>

            {isOwner ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-all shadow-md shadow-purple-600/20 active:scale-95 flex items-center gap-1.5"
              >
                <span>Open Vault</span>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
            ) : isSaved ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all shadow-md active:scale-95 flex items-center gap-1.5"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
                <span>Saved in Vault</span>
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSaveCollection}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold transition-all shadow-md shadow-purple-600/20 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                  title={isLoggedIn ? "Save a copy to your vault" : "Sign in to save this collection"}
                >
                  {isSaving ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span>{isLoggedIn ? "Save to Vault" : "Save Collection"}</span>
                    </>
                  )}
                </button>
                {!isLoggedIn && (
                  <Link
                    to={`/signup?redirect=${encodeURIComponent(window.location.pathname)}`}
                    className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-xs font-medium border border-white/[0.08] transition-all"
                  >
                    Create Free Brain
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-6 sm:py-8 flex flex-col gap-6">
        {/* Toolbar: show filter pills only for non-empty types + search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {filterTabs.length > 2 ? (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06] overflow-x-auto">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === tab.id
                      ? "bg-purple-600 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[10px] tabular-nums ${activeTab === tab.id ? "text-purple-100" : "text-zinc-500"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs text-zinc-500">
              Showing {filteredContents.length} of {contents.length} {contents.length === 1 ? "item" : "items"}
            </div>
          )}

          <div className="relative w-full sm:w-72">
            <input
              type="text"
              placeholder="Search in collection..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs px-3.5 py-2 pl-9 rounded-xl bg-white/[0.03] border border-white/[0.08] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-purple-500/70 transition-colors"
            />
            <svg
              className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>

        {/* Cards Grid */}
        {filteredContents.length === 0 ? (
          <div className="w-full py-20 rounded-2xl border border-dashed border-white/[0.08] text-center text-zinc-500 text-xs">
            {searchQuery ? `No items found matching "${searchQuery}"` : "This collection is currently empty."}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredContents.map(({ _id, type, link, title, description, createdAt }) => (
              <Card
                key={_id}
                _id={_id}
                type={type}
                link={link}
                title={title}
                description={description}
                createdAt={createdAt}
                onCopyToast={showToast}
                isDark={true}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
