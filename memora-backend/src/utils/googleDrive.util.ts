export interface DriveParsedFile {
    id: string;
    name: string;
    mimeType: string;
    link: string;
    type: "pdf" | "video" | "image" | "article";
    subfolderPath?: string | undefined;
}

export interface DriveFolderInfo {
    id: string;
    name: string;
    path: string;
    parentPath: string;
}

export interface DriveFolderResult {
    folderId: string;
    folderName: string;
    files: DriveParsedFile[];
    folders: DriveFolderInfo[];
    subfolderCount: number;
}

interface DriveApiFile {
    id?: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
}

interface DriveApiListResponse {
    files?: DriveApiFile[];
}

/**
 * Extracts Google Drive folder ID from various URL patterns:
 * - https://drive.google.com/drive/folders/:id
 * - https://drive.google.com/drive/u/:idx/folders/:id
 * - https://drive.google.com/drive/mobile/folders/:id
 * - https://drive.google.com/folderview?id=:id
 * - https://drive.google.com/open?id=:id
 * - Or raw folder ID
 */
export function extractDriveFolderId(url: string): string | null {
    if (!url) return null;
    const trimmed = url.trim();

    // Direct folder ID regex check (alphanumeric, dashes, underscores, length >= 15)
    if (/^[a-zA-Z0-9_-]{15,60}$/.test(trimmed)) {
        return trimmed;
    }

    // drive/folders/ID or drive/u/X/folders/ID or drive/mobile/folders/ID
    const folderMatch = trimmed.match(/drive(?:\.google\.com)?\/(?:u\/\d+\/)?(?:mobile\/)?folders\/([a-zA-Z0-9_-]+)/i);
    if (folderMatch && folderMatch[1]) {
        return folderMatch[1];
    }

    // folderview?id=ID or open?id=ID
    const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
    if (queryMatch && queryMatch[1] && trimmed.includes("drive.google.com")) {
        return queryMatch[1];
    }

    return null;
}

/**
 * Maps MIME type and file extension to Memora content type
 */
export function mapMimeToContentType(mimeType: string, fileName: string): "pdf" | "video" | "image" | "article" {
    const mime = (mimeType || "").toLowerCase();
    const name = (fileName || "").toLowerCase();

    if (mime.includes("pdf") || name.endsWith(".pdf")) {
        return "pdf";
    }

    if (
        mime.startsWith("video/") ||
        name.endsWith(".mp4") ||
        name.endsWith(".mov") ||
        name.endsWith(".mkv") ||
        name.endsWith(".webm") ||
        name.endsWith(".avi")
    ) {
        return "video";
    }

    if (
        mime.startsWith("image/") ||
        name.endsWith(".png") ||
        name.endsWith(".jpg") ||
        name.endsWith(".jpeg") ||
        name.endsWith(".webp") ||
        name.endsWith(".gif") ||
        name.endsWith(".svg")
    ) {
        return "image";
    }

    return "article";
}

/**
 * Helper to recursively search an object/array for string values matching specific criteria
 */
function findStringsInItem(item: unknown): string[] {
    const result: string[] = [];
    function search(node: unknown) {
        if (!node) return;
        if (typeof node === "string") result.push(node);
        else if (Array.isArray(node)) node.forEach(search);
    }
    search(item);
    return result;
}

/**
 * Safely extracts a balanced JSON array from raw text without eval or node:vm
 */
function extractJsonArray(text: string, startIndex: number): unknown[] | null {
    let depth = 0;
    let inString = false;
    let quoteChar = "";
    let escape = false;
    let start = -1;

    for (let i = startIndex; i < text.length; i++) {
        const char = text[i];
        if (escape) {
            escape = false;
            continue;
        }
        if (char === "\\") {
            escape = true;
            continue;
        }
        if ((char === '"' || char === "'") && !inString) {
            inString = true;
            quoteChar = char;
            continue;
        } else if (char === quoteChar && inString) {
            inString = false;
            quoteChar = "";
            continue;
        }
        if (!inString) {
            if (char === "[") {
                if (depth === 0) start = i;
                depth++;
            } else if (char === "]") {
                depth--;
                if (depth === 0 && start !== -1) {
                    try {
                        const slice = text.slice(start, i + 1);
                        return JSON.parse(slice) as unknown[];
                    } catch {
                        return null;
                    }
                }
            }
        }
    }
    return null;
}

/**
 * Parses files and subfolders from Google Drive public web HTML using AF_initDataCallback
 */
function parseDriveHtml(html: string): { folderName: string; rawItems: unknown[] } {
    let folderName = "Google Drive Folder";

    // Extract title: e.g. "<title>My Notes – Google Drive</title>"
    const titleMatch = html.match(/<title>(.*?)(?:\s*–\s*|\s*-\s*)Google Drive<\/title>/i) || html.match(/<title>(.*?)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
        const cleaned = titleMatch[1].trim();
        if (cleaned && cleaned.toLowerCase() !== "google drive" && !cleaned.toLowerCase().includes("error 404") && !cleaned.toLowerCase().includes("sign in")) {
            folderName = cleaned;
        }
    }

    const rawItems: unknown[] = [];
    const callbacks = [...html.matchAll(/AF_initDataCallback\s*\(\s*({[\s\S]*?})\s*\);/g)];

    for (const match of callbacks) {
        const rawCallback = match[1];
        if (!rawCallback) continue;

        const dataIdx = rawCallback.indexOf("data:");
        if (dataIdx === -1) continue;

        const parsedData = extractJsonArray(rawCallback, dataIdx);
        if (!parsedData) continue;

        // Generic search for any array that contains Drive items
        function searchForItems(node: unknown): unknown[] | null {
            if (!node || !Array.isArray(node)) return null;

            const isItemList = node.length > 0 && node.every((it: unknown) => {
                if (!Array.isArray(it) || !Array.isArray(it[0])) return false;
                const candId = it[0][1];
                return typeof candId === "string" && /^[a-zA-Z0-9_-]{20,60}$/.test(candId);
            });

            if (isItemList) return node as unknown[];

            for (const child of node) {
                if (Array.isArray(child)) {
                    const found = searchForItems(child);
                    if (found) return found;
                }
            }
            return null;
        }

        const foundList = searchForItems(parsedData);
        if (foundList && Array.isArray(foundList)) {
            rawItems.push(...foundList);
            break;
        }
    }

    return { folderName, rawItems };
}

/**
 * Extracts parsed file/subfolder details from a single raw item node
 */
function extractItemMetadata(item: unknown): { id: string; name: string; mime: string; isFolder: boolean } | null {
    if (!item || !Array.isArray(item)) return null;

    const itemArr = item as unknown[];
    const firstSub = Array.isArray(itemArr[0]) ? (itemArr[0] as unknown[]) : null;
    let id: string = typeof firstSub?.[1] === "string" ? firstSub[1] : "";

    if (!id || !/^[a-zA-Z0-9_-]{20,60}$/.test(id)) {
        const strings = findStringsInItem(item);
        const candId = strings.find(s => /^[a-zA-Z0-9_-]{25,50}$/.test(s) && !s.includes(".") && !s.includes("/"));
        if (candId) id = candId;
    }

    if (!id) return null;

    let mime: string = typeof itemArr[4] === "string" ? itemArr[4] : "";
    if (!mime || !mime.includes("/")) {
        const strings = findStringsInItem(item);
        const candMime = strings.find(s => s.includes("/") && (s.startsWith("application/") || s.startsWith("text/") || s.startsWith("image/") || s.startsWith("video/")));
        if (candMime) mime = candMime;
    }

    const isFolder = mime === "application/vnd.google-apps.folder";

    const item35 = Array.isArray(itemArr[35]) ? (itemArr[35] as unknown[]) : null;
    const item35_0 = Array.isArray(item35?.[0]) ? (item35[0] as unknown[]) : null;
    const item35_0_0 = Array.isArray(item35_0?.[0]) ? (item35_0[0] as unknown[]) : null;
    const name35 = typeof item35_0_0?.[0] === "string" ? item35_0_0[0] : "";

    let name: string = name35;
    if (!name) {
        const strings = findStringsInItem(item);
        const candName = strings.find(s => 
            s !== id && 
            s !== mime && 
            !s.startsWith("http") && 
            !s.includes("Download") && 
            !s.includes("Modified") &&
            !s.includes("Size:") &&
            s.length > 1
        );
        name = candName || (isFolder ? "Folder" : "Drive File");
    }

    return { id, name: name.trim(), mime, isFolder };
}

interface ParsedDriveEntry {
    id: string;
    name: string;
    mime: string;
    isFolder: boolean;
}

function decodeHtmlEntities(text: string): string {
    return text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&#x27;/gi, "'")
        .replace(/&nbsp;/g, " ");
}

/**
 * Parses files and subfolders from Google Drive's static embeddedfolderview HTML
 */
function parseEmbeddedFolderHtml(html: string): {
    folderName: string;
    items: ParsedDriveEntry[];
    requiresAuth: boolean;
} {
    let folderName = "";
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    if (titleMatch?.[1]) {
        const cleaned = decodeHtmlEntities(titleMatch[1]).trim();
        const lower = cleaned.toLowerCase();
        if (
            lower.includes("sign in") ||
            lower.includes("meet google drive") ||
            lower.includes("service login")
        ) {
            return { folderName: "", items: [], requiresAuth: true };
        }
        if (cleaned && lower !== "google drive" && !lower.includes("error 404")) {
            folderName = cleaned;
        }
    }

    const items: ParsedDriveEntry[] = [];
    const entryChunks = html.split(/<div class="flip-entry" id="entry-/i).slice(1);

    for (const chunk of entryChunks) {
        const idMatch = chunk.match(/^([a-zA-Z0-9_-]+)"/);
        const id = idMatch?.[1];
        if (!id) continue;

        const hrefMatch = chunk.match(/<a[^>]+href="([^"]+)"/i);
        const href = hrefMatch?.[1] ?? "";

        const mimeMatch = chunk.match(/googleusercontent\.com\/\d+\/type\/([^"']+)/i);
        const mime = mimeMatch?.[1] ? decodeURIComponent(mimeMatch[1]) : "";

        const titleDivMatch = chunk.match(/<div class="flip-entry-title">([\s\S]*?)<\/div>/i);
        const rawName = titleDivMatch?.[1] ? decodeHtmlEntities(titleDivMatch[1]).trim() : "";

        const isFolder =
            mime === "application/vnd.google-apps.folder" ||
            href.includes("/drive/folders/") ||
            href.includes("folderview?id=");

        items.push({
            id,
            name: rawName || (isFolder ? "Folder" : "Drive File"),
            mime,
            isFolder
        });
    }

    return { folderName, items, requiresAuth: false };
}

/**
 * Fetch Google Drive folder files using Google Drive API v3 (if API key available)
 */
async function fetchViaDriveApi(folderId: string, apiKey: string): Promise<DriveFolderResult> {
    let folderName = "Google Drive Folder";
    try {
        const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${folderId}?fields=name&key=${apiKey}`, {
            signal: AbortSignal.timeout(10000)
        });
        if (metaRes.ok) {
            const metaData = await metaRes.json() as { name?: string };
            if (metaData?.name) folderName = metaData.name;
        }
    } catch {
        // Fallback to default
    }

    const query = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent("files(id,name,mimeType,webViewLink)");
    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=100&key=${apiKey}`;

    const listRes = await fetch(listUrl, { signal: AbortSignal.timeout(10000) });
    if (!listRes.ok) {
        throw new Error(`Google Drive API error: ${listRes.status} ${listRes.statusText}`);
    }

    const listData = await listRes.json() as DriveApiListResponse;
    const driveFiles = listData?.files || [];

    const files: DriveParsedFile[] = [];
    let subfolderCount = 0;

    for (const f of driveFiles) {
        if (f.mimeType === "application/vnd.google-apps.folder") {
            subfolderCount++;
            continue;
        }

        files.push({
            id: f.id || "",
            name: f.name || "Drive File",
            mimeType: f.mimeType || "",
            link: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view?usp=sharing`,
            type: mapMimeToContentType(f.mimeType || "", f.name || "")
        });
    }

    return {
        folderId,
        folderName,
        files,
        folders: [],
        subfolderCount
    };
}

/**
 * Crawls a public Google Drive folder and its subfolders recursively
 */
export async function fetchDriveFolderFiles(
    folderId: string,
    apiKey?: string,
    maxDepth = 2
): Promise<DriveFolderResult> {
    const resolvedApiKey = apiKey || process.env.GOOGLE_DRIVE_API_KEY;
    if (resolvedApiKey) {
        try {
            return await fetchViaDriveApi(folderId, resolvedApiKey);
        } catch (apiErr) {
            console.warn("Drive API v3 failed, falling back to public web scraper:", apiErr);
        }
    }

    const visitedFolders = new Set<string>();
    const allFiles: DriveParsedFile[] = [];
    const allFolders: DriveFolderInfo[] = [];
    let rootFolderName = "Google Drive Folder";
    let totalSubfolders = 0;
    const MAX_TOTAL_FOLDERS = 20;

    async function crawlFolder(currentId: string, depth: number, pathPrefix = "", parentPath = ""): Promise<void> {
        if (depth > maxDepth || visitedFolders.has(currentId) || visitedFolders.size >= MAX_TOTAL_FOLDERS) return;
        visitedFolders.add(currentId);

        const requestHeaders = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9"
        };

        let folderName = "";
        let parsedItems: ParsedDriveEntry[] = [];

        // 1. Try Google Drive's static embeddedfolderview (fast SSR HTML with file list)
        const embedUrl = `https://drive.google.com/embeddedfolderview?id=${currentId}#list`;
        const embedRes = await fetch(embedUrl, {
            headers: requestHeaders,
            signal: AbortSignal.timeout(10000)
        });

        if (!embedRes.ok) {
            if (embedRes.status === 404) {
                throw new Error("Google Drive folder not found (404). Please verify the link.");
            }
            if (embedRes.status === 403) {
                throw new Error("Access denied (403). Please make sure the folder is set to 'Anyone with the link can view'.");
            }
            throw new Error(`Failed to access Google Drive folder (HTTP ${embedRes.status}).`);
        }

        if (embedRes.url.includes("accounts.google.com")) {
            throw new Error("Access denied (403). Please make sure the folder is set to 'Anyone with the link can view'.");
        }

        const embedHtml = await embedRes.text();
        const embedParsed = parseEmbeddedFolderHtml(embedHtml);
        if (embedParsed.requiresAuth) {
            throw new Error("Access denied (403). Please make sure the folder is set to 'Anyone with the link can view'.");
        }

        folderName = embedParsed.folderName;
        parsedItems = embedParsed.items;

        // 2. Fallback to standard /drive/folders HTML if embedded view yielded no entries
        if (parsedItems.length === 0) {
            const url = `https://drive.google.com/drive/folders/${currentId}`;
            const res = await fetch(url, {
                headers: requestHeaders,
                signal: AbortSignal.timeout(10000)
            });

            if (res.ok) {
                const html = await res.text();
                const legacyParsed = parseDriveHtml(html);
                if (!folderName && legacyParsed.folderName) {
                    folderName = legacyParsed.folderName;
                }
                for (const item of legacyParsed.rawItems) {
                    const meta = extractItemMetadata(item);
                    if (meta) parsedItems.push(meta);
                }
            }
        }

        if (depth === 0 && folderName) {
            rootFolderName = folderName;
        }

        const subfoldersToCrawl: { id: string; name: string; path: string }[] = [];

        for (const meta of parsedItems) {
            if (meta.isFolder) {
                totalSubfolders++;
                const folderPath = pathPrefix ? `${pathPrefix}${meta.name}` : meta.name;
                allFolders.push({
                    id: meta.id,
                    name: meta.name,
                    path: folderPath,
                    parentPath: parentPath
                });

                if (depth < maxDepth && visitedFolders.size < MAX_TOTAL_FOLDERS) {
                    subfoldersToCrawl.push({ id: meta.id, name: meta.name, path: folderPath });
                }
            } else {
                allFiles.push({
                    id: meta.id,
                    name: meta.name,
                    mimeType: meta.mime,
                    link: `https://drive.google.com/file/d/${meta.id}/view?usp=sharing`,
                    type: mapMimeToContentType(meta.mime, meta.name),
                    subfolderPath: parentPath || undefined
                });
            }
        }

        for (const sub of subfoldersToCrawl.slice(0, 50)) {
            if (visitedFolders.size >= MAX_TOTAL_FOLDERS) break;
            const nextPrefix = `${sub.path}/`;
            try {
                await crawlFolder(sub.id, depth + 1, nextPrefix, sub.path);
            } catch (err) {
                console.warn(`Failed to crawl subfolder ${sub.name} (${sub.id}):`, err);
            }
        }
    }

    await crawlFolder(folderId, 0);

    if (allFiles.length === 0 && totalSubfolders === 0) {
        throw new Error(
            "No files could be retrieved from this folder. Please ensure the Google Drive folder permissions are set to 'Anyone with the link can view'."
        );
    }

    return {
        folderId,
        folderName: rootFolderName,
        files: allFiles,
        folders: allFolders,
        subfolderCount: totalSubfolders
    };
}
