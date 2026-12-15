import { useCallback, useEffect, useRef, useState } from "react";
import { CrossIcon } from "../../icons/crossIcon";
import axios from "axios";
import { BACKEND_URL } from "../../config";
import type { ContentType } from "../../types/content";
import type { Collection } from "../../types/collection";
import { YoutubeIcon } from "../../icons/youtube";
import { PdfIcon } from "../../icons/pdfIcon";
import { CollectionIcon } from "../collections/CollectionIcon";

export interface ContentPrefill {
    link: string;
    title: string;
    type: ContentType;
}

interface ContentModalProps {
    open: boolean;
    onClose: () => void;
    type?: ContentType;
    onSuccess?: (message?: string, collection?: Collection) => void;
    collections?: Collection[];
    defaultCollectionId?: string | null;
    onSetReminder?: (contentId: string, days: number, note: string) => Promise<void>;
    prefill?: ContentPrefill | null;   // Trending: open with the link/title already filled in
}

interface LinkMetadata {
    title: string;
    description: string;
    image: string;
    favicon: string;
    domain: string;
}

interface SimilarMatch {
    _id: string;
    title: string;
    link: string;
    type: string;
    similarity: number;
    matchReason: "exact_url" | "semantic";
}

const TYPES: { label: string; value: ContentType; renderIcon: () => React.ReactNode }[] = [
    { label: "YouTube", value: "youtube", renderIcon: () => <YoutubeIcon /> },
    { label: "Twitter / X", value: "twitter", renderIcon: () => (
        <img
            width="50"
            height="50"
            src="https://img.icons8.com/ios/50/twitterx--v2.png"
            alt="twitterx--v2"
            className="w-4 h-4 object-contain invert opacity-90"
        />
    ) },
    { label: "Video File", value: "video", renderIcon: () => (
        <img
            width="24"
            height="24"
            src="https://img.icons8.com/softteal-line/24/video.png"
            alt="video"
            className="w-4 h-4 object-contain brightness-110"
        />
    ) },
    { label: "Article", value: "article", renderIcon: () => (
        <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
    ) },
    { label: "PDF Doc", value: "pdf", renderIcon: () => <PdfIcon className="w-4 h-4 text-red-500" /> },
    { label: "Reddit Post", value: "reddit", renderIcon: () => (
        <img
            width="50"
            height="50"
            src="https://img.icons8.com/ios/50/reddit.png"
            alt="reddit"
            className="w-4 h-4 object-contain dark:invert opacity-90"
        />
    ) },
    { label: "Instagram", value: "instagram", renderIcon: () => (
        <img
            width="50"
            height="50"
            src="https://img.icons8.com/ios/50/instagram-new.png"
            alt="instagram"
            className="w-4 h-4 object-contain dark:invert opacity-90"
        />
    ) },
];

function isValidUrl(str: string): boolean {
    try {
        const url = new URL(str.startsWith("http") ? str : `https://${str}`);
        return !!url.hostname.includes(".");
    } catch {
        return false;
    }
}

export function isDriveFolderUrl(urlStr: string): boolean {
    if (!urlStr) return false;
    const str = urlStr.trim();
    return (
        /drive(?:\.google\.com)?\/(?:u\/\d+\/)?(?:mobile\/)?folders\/([a-zA-Z0-9_-]+)/i.test(str) ||
        /drive(?:\.google\.com)?\/(?:folderview|open)\?.*?\bid=([a-zA-Z0-9_-]+)/i.test(str) ||
        (/[?&]id=([a-zA-Z0-9_-]{15,60})/i.test(str) && str.includes("drive.google.com"))
    );
}

function CollectionSelect({
    collections,
    value,
    onChange,
    emptyLabel,
    focusClass = "focus:border-purple-500",
}: {
    collections: Collection[];
    value: string | null;
    onChange: (id: string | null) => void;
    emptyLabel: string;
    focusClass?: string;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement | null>(null);
    const selected = collections.find((c) => c._id === value) || null;

    useEffect(() => {
        if (!open) return;
        const handleOutside = (e: MouseEvent) => {
            if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-xs sm:text-sm ${focusClass} outline-none transition-all cursor-pointer`}
            >
                <span className="flex items-center gap-2 min-w-0">
                    {selected ? (
                        <>
                            <CollectionIcon icon={selected.icon} className="w-4 h-4 shrink-0" />
                            <span className="truncate font-medium">{selected.title}</span>
                        </>
                    ) : (
                        <span className="truncate">{emptyLabel}</span>
                    )}
                </span>
                <svg className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
            </button>

            {open && (
                <div className="absolute top-full left-0 right-0 mt-1.5 p-1 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 rounded-xl shadow-xl z-50 max-h-52 overflow-y-auto">
                    <button
                        type="button"
                        onClick={() => {
                            onChange(null);
                            setOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm text-left transition-colors cursor-pointer ${
                            !selected
                                ? "bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 font-medium"
                                : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                        }`}
                    >
                        <span className="truncate">{emptyLabel}</span>
                    </button>
                    {collections.map((c) => (
                        <button
                            key={c._id}
                            type="button"
                            onClick={() => {
                                onChange(c._id);
                                setOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm text-left transition-colors cursor-pointer ${
                                selected?._id === c._id
                                    ? "bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 font-medium"
                                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                            }`}
                        >
                            <CollectionIcon icon={c.icon} className="w-4 h-4 shrink-0" />
                            <span className="truncate">{c.title}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

const REMINDER_OPTIONS: { value: number; label: string }[] = [
    { value: 0, label: "No reminder" },
    { value: 1, label: "Tomorrow" },
    { value: 3, label: "In 3 days" },
    { value: 7, label: "In 1 week" },
    { value: 30, label: "In 1 month" },
];

function ReminderClockIcon() {
    return (
        <img
            width="16"
            height="16"
            src="https://img.icons8.com/sf-black-filled/64/clock.png"
            alt="clock"
            className="w-4 h-4 object-contain shrink-0 dark:invert opacity-80 dark:opacity-90"
        />
    );
}

function ReminderSelect({
    value,
    onChange,
}: {
    value: number;
    onChange: (days: number) => void;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement | null>(null);
    const selected = REMINDER_OPTIONS.find((opt) => opt.value === value) ?? {
        value: 0,
        label: "No reminder",
    };

    useEffect(() => {
        if (!open) return;
        const handleOutside = (e: MouseEvent) => {
            if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-sm focus:border-purple-500 dark:focus:border-purple-500 outline-none transition-all cursor-pointer"
            >
                <span className="flex items-center gap-2 min-w-0">
                    {selected.value > 0 && <ReminderClockIcon />}
                    <span className="truncate">{selected.label}</span>
                </span>
                <svg className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
            </button>

            {open && (
                <div className="absolute bottom-full left-0 right-0 mb-1.5 p-1 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 rounded-xl shadow-xl z-50">
                    {REMINDER_OPTIONS.map((opt) => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                                onChange(opt.value);
                                setOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors cursor-pointer ${
                                value === opt.value
                                    ? "bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 font-medium"
                                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                            }`}
                        >
                            {opt.value > 0 && <ReminderClockIcon />}
                            <span>{opt.label}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function CreateContentModal({ 
    open, 
    onClose, 
    type: initialType = "youtube", 
    onSuccess,
    collections = [],
    defaultCollectionId = null,
    onSetReminder,
    prefill = null,
}: ContentModalProps) {
    const titleRef = useRef<HTMLInputElement | null>(null);
    const linkRef = useRef<HTMLInputElement | null>(null);
    const descRef = useRef<HTMLTextAreaElement | null>(null);
    const [type, setType] = useState<ContentType>(initialType);
    const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(defaultCollectionId || null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [metadata, setMetadata] = useState<LinkMetadata | null>(null);
    const [fetchingMeta, setFetchingMeta] = useState(false);
    const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [titleText, setTitleText] = useState("");
    const [descText, setDescText] = useState("");
    const [detectedTypeLabel, setDetectedTypeLabel] = useState<string | null>(null);
    const [isLinkValid, setIsLinkValid] = useState<boolean | null>(null);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const dropdownRef = useRef<HTMLDivElement | null>(null);
    const [similarMatches, setSimilarMatches] = useState<SimilarMatch[]>([]);
    const [checkingSimilar, setCheckingSimilar] = useState(false);
    const similarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Google Drive Folder specific state
    const [isDriveFolder, setIsDriveFolder] = useState(false);
    const [customDriveTitle, setCustomDriveTitle] = useState("");
    const [driveApiKey, setDriveApiKey] = useState("");
    const [showApiKeyInput, setShowApiKeyInput] = useState(false);
    const [recursiveSubfolders, setRecursiveSubfolders] = useState(true);
    // optional reminder for the new card (0 = none)
    const [remindInDays, setRemindInDays] = useState(0);

    // Reset state when modal opens/closes
    useEffect(() => {
        if (open) {
            setSelectedCollectionId(defaultCollectionId || null);
            setMetadata(null);
            setFetchingMeta(false);
            setTitleManuallyEdited(false);
            setTitleText("");
            setDescText("");
            setDetectedTypeLabel(null);
            setIsLinkValid(null);
            setError(null);
            setIsDropdownOpen(false);
            setSimilarMatches([]);
            setCheckingSimilar(false);
            setIsDriveFolder(false);
            setCustomDriveTitle("");
            setDriveApiKey("");
            setShowApiKeyInput(false);
            setRecursiveSubfolders(true);
            setRemindInDays(0);

            if (prefill) {
                // the link box is uncontrolled (ref), so set its value directly
                if (linkRef.current) linkRef.current.value = prefill.link;
                setTitleText(prefill.title.slice(0, 200));
                setType(prefill.type);
                setIsLinkValid(true);
            }
        }
    }, [open, defaultCollectionId, prefill]);

    // close the type dropdown when clicking anywhere outside it
    useEffect(() => {
        if (!isDropdownOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && e.target instanceof Node && !dropdownRef.current.contains(e.target)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [isDropdownOpen]);

    // Debounced ML similarity check against user's existing vault
    useEffect(() => {
        if (!open || isDriveFolder) {
            setSimilarMatches([]);
            return;
        }
        const trimmedTitle = titleText.trim();
        if (trimmedTitle.length < 4) {
            setSimilarMatches([]);
            return;
        }

        if (similarTimerRef.current) clearTimeout(similarTimerRef.current);
        similarTimerRef.current = setTimeout(async () => {
            try {
                setCheckingSimilar(true);
                const url = linkRef.current?.value?.trim() || "";
                const res = await axios.post(
                    `${BACKEND_URL}/api/v1/content/check-similar`,
                    { url: url || undefined, title: trimmedTitle, description: descText.trim() },
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem("token")}`
                        }
                    }
                );
                setSimilarMatches(res.data?.matches || []);
            } catch {
                // Silent fallback so saving never blocks if ML check fails
            } finally {
                setCheckingSimilar(false);
            }
        }, 650);

        return () => {
            if (similarTimerRef.current) clearTimeout(similarTimerRef.current);
        };
    }, [open, isDriveFolder, titleText, descText]);

    const fetchMetadata = useCallback(async (url: string) => {
        if (!isValidUrl(url) || isDriveFolderUrl(url)) return;
        try {
            setFetchingMeta(true);
            const response = await axios.get(`${BACKEND_URL}/api/v1/content/preview/metadata`, {
                params: { url },
                headers: {
                    Authorization: `Bearer ${localStorage.getItem("token")}`
                }
            });
            const data: LinkMetadata & { isPdf?: boolean; type?: string } = response.data;
            setMetadata(data);

            // Auto-detect PDF from server response
            if (
                data?.isPdf ||
                data?.type === "pdf" ||
                data?.description === "PDF Document" ||
                data?.title?.toLowerCase().endsWith(".pdf") ||
                data?.title?.toLowerCase().includes(".pdf")
            ) {
                setType("pdf");
            }

            // Auto-fill title only if user hasn't manually edited it and the title is meaningful (not just domain)
            const isMeaningfulTitle = data.title && data.domain && data.title.toLowerCase() !== data.domain.toLowerCase();
            if (!titleManuallyEdited && isMeaningfulTitle && titleRef.current) {
                const autoTitle = data.title.slice(0, 200);
                titleRef.current.value = autoTitle;
                setTitleText(autoTitle);
            }
        } catch {
            // Silently fail — metadata is optional enrichment
        } finally {
            setFetchingMeta(false);
        }
    }, [titleManuallyEdited]);

    const handleLinkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const rawVal = e.target.value.trim();
        const val = rawVal.toLowerCase();

        // Check for Google Drive folder
        const driveFolderDetected = isDriveFolderUrl(rawVal);
        setIsDriveFolder(driveFolderDetected);

        // Update URL validity
        if (!rawVal) {
            setIsLinkValid(null);
            setDetectedTypeLabel(null);
        } else {
            setIsLinkValid(isValidUrl(rawVal) || driveFolderDetected);
        }

        if (driveFolderDetected) {
            setDetectedTypeLabel("Google Drive Folder");
            if (!titleManuallyEdited && titleRef.current && !titleRef.current.value) {
                titleRef.current.value = "Google Drive Folder Import";
                setTitleText("Google Drive Folder Import");
            }
        } else if (
            val.includes(".pdf") || 
            val.includes("/pdf") || 
            val.includes("arxiv.org/pdf") ||
            val.includes("arxiv.org/abs") ||
            val.includes("drive.google.com") ||
            val.includes("docs.google.com") ||
            val.includes("openreview.net/pdf") ||
            val.includes("format=pdf") ||
            val.includes("download=pdf") ||
            val.includes("type=pdf") ||
            val.endsWith(".pdf")
        ) {
            setType("pdf");
            setDetectedTypeLabel("PDF Document");
        } else if (val.includes("youtube.com") || val.includes("youtu.be")) {
            setType("youtube");
            setDetectedTypeLabel("YouTube Video");
        } else if (val.includes(".mp4") || val.includes(".webm") || val.includes(".ogg")) {
            setType("video");
            setDetectedTypeLabel("Video File");
        } else if (val.includes("x.com") || val.includes("twitter.com")) {
            setType("twitter");
            setDetectedTypeLabel("Twitter / X");
        } else if (val.includes("reddit.com") || val.includes("redd.it")) {
            setType("reddit");
            setDetectedTypeLabel("Reddit Post");
        } else if (val.includes("instagram.com")) {
            setType("instagram");
            setDetectedTypeLabel("Instagram");
        } else if (isValidUrl(rawVal)) {
            setType("article");
            setDetectedTypeLabel("Article / Web Page");
        }

        // Debounce metadata fetch for non-folder links
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (!driveFolderDetected) {
            debounceRef.current = setTimeout(() => {
                if (rawVal && isValidUrl(rawVal)) {
                    fetchMetadata(rawVal);
                } else {
                    setMetadata(null);
                }
            }, 500);
        } else {
            setMetadata(null);
        }
    };

    async function addContent(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        const title = (titleText || titleRef.current?.value || "").trim();
        const link = linkRef.current?.value?.trim();
        const description = (descText || descRef.current?.value || "").trim();

        if (!link) {
            setError("Please provide a valid URL.");
            return;
        }

        const isFolder = isDriveFolder || isDriveFolderUrl(link);

        // Handle Google Drive folder ingestion workflow
        if (isFolder) {
            try {
                setLoading(true);
                const response = await axios.post(
                    `${BACKEND_URL}/api/v1/content/import/drive-folder`,
                    {
                        url: link,
                        collectionId: selectedCollectionId || undefined,
                        collectionTitle: !selectedCollectionId ? (customDriveTitle.trim() || undefined) : undefined,
                        apiKey: driveApiKey.trim() || undefined,
                        maxDepth: recursiveSubfolders ? 2 : 0
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem("token")}`
                        }
                    }
                );

                const successMsg = response.data?.message || `Imported ${response.data?.importedCount || 0} files successfully! 🎉`;
                if (onSuccess) onSuccess(successMsg, response.data?.collection);
                onClose();
            } catch (err: any) {
                const msg = err?.response?.data?.message || "Failed to import Google Drive folder. Please verify permissions.";
                setError(msg);
            } finally {
                setLoading(false);
            }
            return;
        }

        if (!title) {
            setError("Please fill in both title and link URL.");
            return;
        }

        try {
            setLoading(true);
            const response = await axios.post(
                `${BACKEND_URL}/api/v1/content`,
                { link, type, title, description, collectionId: selectedCollectionId || null },
                {
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem("token")}`
                    }
                }
            );

            // optional reminder: the card is already saved, so a failure here must not lose it
            let successMsg = "Memory saved successfully! ✨";
            const newContentId: string | undefined = response.data?.content?._id;
            if (remindInDays > 0 && newContentId && onSetReminder) {
                try {
                    await onSetReminder(newContentId, remindInDays, "");
                    successMsg = "Memory saved with a reminder ⏰";
                } catch {
                    successMsg = "Memory saved, but the reminder couldn't be set";
                }
            }

            if (onSuccess) onSuccess(successMsg);
            onClose();
        } catch (err: any) {
            if (err?.response?.status === 409) {
                setError("This link is already saved in your vault.");
            } else {
                setError(err?.response?.data?.message || "Failed to add memory. Please check URL.");
            }
        } finally {
            setLoading(false);
        }
    }

    const isPermissionError = error && (
        error.includes("Anyone with the link") ||
        error.includes("permission") ||
        error.includes("access") ||
        error.includes("No files could be retrieved") ||
        error.includes("private")
    );

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#111] rounded-3xl border border-gray-200 dark:border-white/10 shadow-2xl w-full max-w-lg overflow-hidden p-6 sm:p-8 relative max-h-[90vh] overflow-y-auto transform transition-all">
                {/* Header */}
                <div className="flex items-center justify-between pb-5 border-b border-gray-100 dark:border-white/10">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
                            {isDriveFolder ? "📁 Import Drive Folder" : "Add New Memory"}
                        </h2>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            {isDriveFolder 
                                ? "Auto-extract and organize folder files into a collection" 
                                : "Save videos, tweets, articles, PDFs or Drive folders to your brain"}
                        </p>
                    </div>
                    <button 
                        onClick={onClose}
                        className="p-2 text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 rounded-full transition-colors cursor-pointer"
                    >
                        <CrossIcon />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={addContent} className="mt-6 flex flex-col gap-5">
                    {/* Permission Guidance Banner when restricted error occurs */}
                    {isPermissionError ? (
                        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 flex flex-col gap-2.5 animate-in fade-in duration-200">
                            <div className="flex items-center gap-2">
                                <span className="text-lg">🔒</span>
                                <span className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                                    Google Drive Sharing Required
                                </span>
                            </div>
                            <p className="text-xs text-amber-700 dark:text-amber-300/90 leading-relaxed">
                                {error}
                            </p>
                            <div className="p-2.5 rounded-xl bg-white/60 dark:bg-black/30 text-[11px] space-y-1">
                                <p className="font-semibold text-amber-900 dark:text-amber-200">How to fix in 10 seconds:</p>
                                <ol className="list-decimal list-inside space-y-0.5 text-gray-700 dark:text-gray-300">
                                    <li>In Google Drive, right-click folder ➔ click <strong>Share</strong></li>
                                    <li>Change General access from <strong>Restricted</strong> to <strong>Anyone with the link</strong></li>
                                    <li>Click <strong>Copy link</strong> and retry</li>
                                </ol>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowApiKeyInput(!showApiKeyInput)}
                                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start mt-0.5 cursor-pointer"
                            >
                                {showApiKeyInput ? "Hide API Key input" : "Have a Google Drive API Key? Click here"}
                            </button>
                        </div>
                    ) : error && error.includes("already saved") ? (
                        <div className="px-4 py-3 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-500/30 text-xs text-purple-900 dark:text-purple-200 flex items-start gap-2.5 animate-in fade-in">
                            <span className="shrink-0 text-base leading-none">🧠</span>
                            <div>
                                <span className="font-bold block mb-0.5">Already in Your Vault</span>
                                <span className="leading-relaxed">This exact link is already saved in your second brain.</span>
                            </div>
                        </div>
                    ) : error && (
                        <div className="px-4 py-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-xs text-red-600 dark:text-red-400 flex items-start gap-2.5">
                            <span className="shrink-0 text-base leading-none">⚠️</span>
                            <span className="leading-relaxed">{error}</span>
                        </div>
                    )}

                    {/* Link Input (prominent at top) */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                                URL / Link / Folder
                            </label>
                            {detectedTypeLabel && !isDriveFolder && (
                                <span className="text-[11px] font-medium text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10 px-2 py-0.5 rounded-full animate-in fade-in">
                                    ✨ Auto-detected as {detectedTypeLabel}
                                </span>
                            )}
                        </div>
                        <div className="relative">
                            <input
                                ref={linkRef}
                                type="text"
                                onChange={handleLinkChange}
                                placeholder="https://drive.google.com/drive/folders/..., https://arxiv.org/pdf/..., etc."
                                className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-sm focus:border-purple-500 dark:focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 dark:focus:ring-purple-500/20 outline-none transition-all placeholder:text-gray-400 dark:placeholder:text-gray-600 pr-10"
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                                {fetchingMeta && (
                                    <div className="w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                                )}
                                {isLinkValid && !fetchingMeta && (
                                    <span className="text-emerald-500 text-sm font-bold" title="Valid Web Link">✓</span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Google Drive Folder Banner & Controls */}
                    {isDriveFolder ? (
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-500/25 dark:border-blue-400/25 shadow-sm flex flex-col gap-3.5 animate-in fade-in duration-300">
                            <div className="flex items-start gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-500/20 dark:bg-blue-500/30 text-blue-600 dark:text-blue-300 flex items-center justify-center text-xl shrink-0 shadow-inner">
                                    📁
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                                            Google Drive Folder Detected
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/20 text-blue-600 dark:text-blue-300">
                                            Batch Ingest
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                                        Memora will scan this folder, extract all files (PDFs, docs, videos, notes) across subfolders, and automatically organize them into a dedicated Collection in your second brain.
                                    </p>
                                </div>
                            </div>

                            <div className="pt-1 border-t border-blue-500/15 dark:border-blue-400/15 flex flex-col gap-3">
                                {collections && collections.length > 0 && (
                                    <div>
                                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">
                                            Import Into
                                        </label>
                                        <CollectionSelect
                                            collections={collections}
                                            value={selectedCollectionId}
                                            onChange={setSelectedCollectionId}
                                            emptyLabel="✨ Create new collection (from Drive folder)"
                                            focusClass="focus:border-blue-500"
                                        />
                                    </div>
                                )}

                                {!selectedCollectionId && (
                                    <div>
                                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">
                                            Collection Name <span className="font-normal lowercase text-gray-400">(optional - auto-detected from Drive if blank)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={customDriveTitle}
                                            onChange={(e) => setCustomDriveTitle(e.target.value)}
                                            placeholder="e.g. Distributed Systems Notes 2026"
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-xs text-gray-900 dark:text-white outline-none focus:border-blue-500 transition-all placeholder:text-gray-400"
                                        />
                                    </div>
                                )}

                                <div className="flex items-center justify-between gap-4">
                                    <label className="flex items-center gap-2.5 cursor-pointer text-xs text-gray-700 dark:text-gray-300 select-none">
                                        <input
                                            type="checkbox"
                                            checked={recursiveSubfolders}
                                            onChange={(e) => setRecursiveSubfolders(e.target.checked)}
                                            className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer accent-blue-600"
                                        />
                                        <span className="font-medium">Recursively crawl subfolders</span>
                                    </label>

                                    <button
                                        type="button"
                                        onClick={() => setShowApiKeyInput(!showApiKeyInput)}
                                        className="text-[11px] text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 cursor-pointer underline"
                                    >
                                        {showApiKeyInput ? "Hide API Key" : "Add API Key"}
                                    </button>
                                </div>

                                {showApiKeyInput && (
                                    <div className="pt-2 border-t border-blue-500/10">
                                        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">
                                            🔑 Google Drive API Key <span className="font-normal lowercase text-gray-400">(optional)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={driveApiKey}
                                            onChange={(e) => setDriveApiKey(e.target.value)}
                                            placeholder="AIzaSy..."
                                            className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-xs text-gray-900 dark:text-white outline-none focus:border-blue-500 transition-all placeholder:text-gray-400"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Content Type Selector */}
                            <div>
                                <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-2">
                                    Select Type
                                </label>
                                <div className="relative" ref={dropdownRef}>
                                    <button
                                        type="button"
                                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-sm focus:border-purple-500 dark:focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 outline-none transition-all cursor-pointer"
                                    >
                                        <div className="flex items-center gap-2">
                                            {type === "article" && metadata?.favicon ? (
                                                <img src={metadata.favicon} alt="" className="w-5 h-5 rounded-sm object-contain bg-white p-0.5" />
                                            ) : (
                                                TYPES.find(t => t.value === type)?.renderIcon()
                                            )}
                                            <span className="font-medium">{TYPES.find(t => t.value === type)?.label}</span>
                                        </div>
                                        <svg className={`w-4 h-4 text-gray-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                                        </svg>
                                    </button>
                                    
                                    {isDropdownOpen && (
                                        <div className="absolute top-full left-0 right-0 mt-2 p-1 bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 rounded-xl shadow-xl z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                                            {TYPES.map((t) => (
                                                <button
                                                    key={t.value}
                                                    type="button"
                                                    onClick={() => {
                                                        setType(t.value);
                                                        setIsDropdownOpen(false);
                                                    }}
                                                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                                                        type === t.value
                                                            ? "bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400"
                                                            : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                                                    }`}
                                                >
                                                    {t.value === "article" && metadata?.favicon ? (
                                                        <img src={metadata.favicon} alt="" className="w-5 h-5 rounded-sm object-contain bg-white p-0.5" />
                                                    ) : (
                                                        t.renderIcon()
                                                    )}
                                                    {t.label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Live Metadata Preview */}
                            {metadata && (metadata.title || metadata.image) && (
                                <div className="rounded-xl border border-purple-100 dark:border-purple-500/20 bg-gradient-to-br from-purple-50/60 to-indigo-50/40 dark:from-purple-500/10 dark:to-indigo-500/10 p-3 flex gap-3 items-start animate-in fade-in duration-300">
                                    {metadata.image && (
                                        <img
                                            src={metadata.image}
                                            alt="Preview"
                                            className="w-16 h-16 rounded-lg object-cover shrink-0 border border-gray-200 dark:border-white/10"
                                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                        />
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            {metadata.favicon && (
                                                <img src={metadata.favicon} alt="" className="w-3.5 h-3.5 rounded-sm bg-white" />
                                            )}
                                            <span className="text-[10px] font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
                                                {metadata.domain || "Preview"}
                                            </span>
                                        </div>
                                        {metadata.title && (
                                            <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 line-clamp-1">{metadata.title}</p>
                                        )}
                                        {metadata.description && (
                                            <p className="text-[11px] text-gray-500 dark:text-gray-400 line-clamp-2 mt-0.5">{metadata.description}</p>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Smart ML Similarity Alert */}
                            {(checkingSimilar || similarMatches.length > 0) && (
                                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 p-3 flex flex-col gap-2 animate-in fade-in duration-200">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                            <span>✨</span>
                                            <span>
                                                {checkingSimilar
                                                    ? "Checking vault for similar bookmarks..."
                                                    : `Already saved ${similarMatches.length} similar ${similarMatches.length === 1 ? "memory" : "memories"}`}
                                            </span>
                                        </span>
                                    </div>
                                    {similarMatches.map((m) => (
                                        <a
                                            key={m._id}
                                            href={m.link}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-black/30 border border-amber-200/70 dark:border-white/10 hover:border-purple-400 transition-colors"
                                        >
                                            <span className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">
                                                {m.title}
                                            </span>
                                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 shrink-0">
                                                {m.matchReason === "exact_url" ? "Exact Link" : `${Math.round(m.similarity * 100)}% match`}
                                            </span>
                                        </a>
                                    ))}
                                </div>
                            )}

                            {/* Collection Selector */}
                            {collections && collections.length > 0 && (
                                <div>
                                    <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1.5">
                                        Collection <span className="font-normal lowercase">(optional folder)</span>
                                    </label>
                                    <CollectionSelect
                                        collections={collections}
                                        value={selectedCollectionId}
                                        onChange={setSelectedCollectionId}
                                        emptyLabel="🏠 Home (no collection)"
                                    />
                                </div>
                            )}

                            {/* Title Input */}
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                                        Memory Title
                                        {metadata?.title && !titleManuallyEdited && (
                                            <span className="ml-2 text-[10px] font-medium text-purple-500 dark:text-purple-400 normal-case tracking-normal">
                                                ✨ Auto-filled from link
                                            </span>
                                        )}
                                    </label>
                                    <span className={`text-[10px] tabular-nums ${titleText.length >= 190 ? 'text-amber-500 font-bold' : 'text-gray-400'}`}>
                                        {titleText.length}/200
                                    </span>
                                </div>
                                <input
                                    ref={titleRef}
                                    type="text"
                                    maxLength={200}
                                    value={titleText}
                                    onChange={(e) => {
                                        setTitleText(e.target.value);
                                        setTitleManuallyEdited(true);
                                    }}
                                    placeholder="e.g. Building Next-Gen Web Apps with React"
                                    className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-sm focus:border-purple-500 dark:focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 dark:focus:ring-purple-500/20 outline-none transition-all placeholder:text-gray-400 dark:placeholder:text-gray-600"
                                />
                            </div>

                            {/* Description Input */}
                            {type !== "twitter" && (
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                                            Description <span className="font-normal lowercase">(optional)</span>
                                        </label>
                                        <span className={`text-[10px] tabular-nums ${descText.length >= 4800 ? 'text-amber-500 font-bold' : 'text-gray-400'}`}>
                                            {descText.length}/5000
                                        </span>
                                    </div>
                                    <textarea
                                        ref={descRef}
                                        rows={2}
                                        maxLength={5000}
                                        value={descText}
                                        onChange={(e) => setDescText(e.target.value)}
                                        placeholder="Add your thoughts or summary here..."
                                        className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white text-sm focus:border-purple-500 dark:focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 dark:focus:ring-purple-500/20 outline-none transition-all resize-none placeholder:text-gray-400 dark:placeholder:text-gray-600"
                                    />
                                </div>
                            )}

                            {/* Reminder (optional) */}
                            {onSetReminder && (
                                <div>
                                    <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1.5">
                                        Remind me <span className="font-normal lowercase">(optional, at 12:00 PM)</span>
                                    </label>
                                    <ReminderSelect
                                        value={remindInDays}
                                        onChange={setRemindInDays}
                                    />
                                </div>
                            )}
                        </>
                    )}

                    {/* Submit Button */}
                    <div className="pt-2 flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors duration-200 cursor-pointer border border-gray-200 dark:border-white/10 bg-gray-100 hover:bg-gray-200 text-gray-700 hover:text-gray-900 dark:bg-white/5 dark:hover:bg-white/10 dark:text-gray-300 dark:hover:text-white active:scale-95"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className={`px-6 py-2.5 rounded-xl font-semibold text-sm shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center min-w-[140px] text-white ${
                                isDriveFolder
                                    ? "bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 shadow-blue-500/25 min-w-[190px]"
                                    : "bg-purple-600 hover:bg-purple-700 shadow-purple-500/20"
                            }`}
                        >
                            {loading ? (
                                <div className="flex items-center gap-2">
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                    <span>{isDriveFolder ? "Importing Drive Files..." : "Saving..."}</span>
                                </div>
                            ) : (
                                isDriveFolder ? "⚡ Import Drive Folder" : "Save Memory"
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
