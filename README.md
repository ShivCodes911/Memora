# Memora

**Memora is an AI-assisted "second brain" for links.** Save YouTube videos, X/Twitter posts, Reddit & Instagram links, web articles, PDFs, and Google Drive folders in one vault, prevent semantic duplicates before saving, chat with Gemini AI about any saved card, and proactively resurface bookmarks ahead of upcoming calendar events and scheduled reminders.

---

## Why Memora

Useful links end up scattered across browser bookmarks, chat messages, and "watch later" lists. When you need them again—or want to share a curated topic—they are buried or forgotten.

Memora turns passive bookmarks into an active knowledge workspace:

- **Save & Deduplicate (Local ML):** Save videos, tweets, Reddit/Instagram posts, articles, or PDFs with fast previews (including YouTube oEmbed), while local embeddings (`Xenova/all-MiniLM-L6-v2`) warn you before saving near-duplicates—inside both the web app and the Chrome/Brave browser extension.
- **Organize & Import:** Sort links into **nested collections & subfolders**, browse via the **Folder Tree Drawer**, or recursively import public Google Drive folders (without needing an API key) into a new or existing collection.
- **Proactive Calendar Recall & Push Reminders:** Sync your personal `.ics` calendar feed and default Holidays & Festivals so Memora ranks relevant saved bookmarks within a **15-day** window, plus schedule card reminders with **VAPID Web Push** notifications.
- **Card-Aware AI Chat & Sharing:** Open a streaming **Gemini AI** conversation grounded in any card's title, link, and notes, or share any collection (`/share/c/:shareHash`) or whole brain (`/share/:shareLink`) read-only with 1-click cloning.

---

## Features

| Feature | Description |
|---|---|
| **Accounts & Isolation** | Username/password auth with `bcrypt` hashing and JWT sessions (`POST /auth/signup`, `POST /auth/signin`, `GET /auth/me`). All private queries scope strictly by `userId`. |
| **Save, Preview & SSRF Guard** | Supports `youtube`, `video`, `twitter`, `reddit`, `instagram`, `pdf`, `article`, `image`, `audio`, and `shared_brain`. Link previews use YouTube oEmbed (`fetchYouTubeOembed`) and SSRF-protected scraping (`safeUrl.util.ts`). |
| **ML Smart Duplicate Detection** | Generates local 384-d embeddings (`Xenova/all-MiniLM-L6-v2`) combining title, notes, and folder name (`POST /content/check-similar`, `POST /content/backfill-embeddings`). |
| **Browser Extension (MV3)** | Chrome/Brave extension (`memora-extension/`) that catches SPA URL transitions (including Instagram search & post captions), pops up a floating Shadow DOM alert when related memories exist, and saves links in 1 click. |
| **Calendar Sync & 15-Day ML Recall** | Floating **Calendar** drawer with interactive month grid, personal HTTPS `.ics` sync (`FREQ=YEARLY` support), default Holidays & Festivals feed, and occasion-aware cosine + keyword recall for the next 15 days. |
| **Card-Aware Gemini AI Chat** | Contextual per-card AI chat (`POST /chat`) with Server-Sent Events (SSE) streaming and persistent conversation history rendered with Markdown (`react-markdown` + `remark-gfm`). |
| **Scheduled Reminders & Web Push** | Set per-card reminders (`Tomorrow`, `3 days`, `1 week`, `1 month`, or custom days) delivered via Service Worker (`public/sw.js`) VAPID Web Push and cron endpoints (`/jobs/reminders`, `/jobs/inactivity`). |
| **In-App Readers, Notes & Edit Title** | 16:9 blurred-backdrop video modal, full-screen PDF/Drive reader, expandable card notes, favorites (`❤️`), inline/menu **Edit title**, and 1-click move across collections. |
| **Nested Collections & Drive Import** | Custom sticker/icon folders (`parentId` nesting), Folder Tree Drawer, recursive deletion (removes subfolders, items, and attached reminders), and recursive public Google Drive import via `embeddedfolderview` + optional API v3. |
| **Trending Feed & Public Sharing** | Live DEV.to trending articles (`/trending`) with 1-click **Save to Vault**, bulk delete up to 100 items, and secret read-only sharing + cloning (`/share/c/:shareHash`, `/share/:shareLink`). |

---

## Data Model & Architecture

```mermaid
erDiagram
    USER ||--o{ COLLECTION : owns
    COLLECTION ||--o{ COLLECTION : "nests via parentId"
    USER ||--o{ CONTENT : saves
    COLLECTION |o--o{ CONTENT : contains
    USER ||--o{ EVENT : schedules
    USER ||--o{ REMINDER : creates
    CONTENT ||--o{ REMINDER : triggers
    USER ||--o{ CONVERSATION : chats
    CONTENT |o--o{ CONVERSATION : "scopes context for"
    USER ||--o{ PUSH_SUBSCRIPTION : registers
    USER ||--o| LINK : "shares whole brain via"

    USER {
        ObjectId _id
        string username
        string password "bcrypt hash"
        string calendarIcsUrl "select: false"
        boolean syncFestivals
    }
    COLLECTION {
        ObjectId _id
        string title
        string icon
        ObjectId userId
        ObjectId parentId "null = root"
        string shareHash "only while shared"
    }
    CONTENT {
        ObjectId _id
        string link
        string type "10 content types"
        string title
        string description
        number[] embedding "384-d MiniLM vector"
        boolean isFavourite
        ObjectId userId
        ObjectId collectionId "null = Home Vault"
    }
    EVENT {
        ObjectId _id
        string title
        Date eventDate
        string category
        string source "manual | personal_ics | festival_ics"
        string externalUid
        ObjectId userId
    }
    REMINDER {
        ObjectId _id
        ObjectId userId
        ObjectId contentId
        Date remindAt
        string note
    }
    CONVERSATION {
        ObjectId _id
        ObjectId userId
        ObjectId contentId "optional card scope"
        array messages
    }
    PUSH_SUBSCRIPTION {
        ObjectId _id
        ObjectId userId
        string endpoint
        object keys
    }
    LINK {
        string hash
        ObjectId userId
    }
```

### Content Types

`youtube`, `twitter`, `image`, `video`, `article`, `audio`, `pdf`, `shared_brain`, `reddit`, `instagram`

---

## Workflows

### 1. Request Lifecycle
```text
Request → Express 5 router → authMiddleware (JWT) / cronMiddleware → Zod v4 validator → controller → Mongoose 9 → MongoDB Atlas
```

### 2. Local ML Duplicate Check & Calendar Recall
- On `POST /content` or `PUT/PATCH /content/:contentId` (when title/description changes), `embedding.util.ts` builds a local 384-d `Xenova/all-MiniLM-L6-v2` vector (controlled by `ENABLE_EMBEDDINGS`).
- `POST /content/check-similar` evaluates normalized URL equality, cosine similarity, and token overlap (`>= 0.48`) against the user's vault.
- `GET /events/recommendations?days=15` scores saved items against upcoming events (`personal_ics`, `festival_ics`, `manual`) using cosine similarity + whole-word keyword boosts.

### 3. Google Drive Folder Ingestion
- `POST /content/import/drive-folder` accepts `{ url, collectionId?, collectionTitle?, apiKey?, maxDepth? }`.
- Uses Google Drive API v3 when an API key is supplied, or scrapes public `"Anyone with the link"` folders via Google Drive's static `embeddedfolderview` endpoint (with `/drive/folders` fallback) and nests Drive subfolders cleanly under either the chosen `collectionId` or a new root collection.

---

## API Reference

Base URL: `http://localhost:3000/api/v1` (plus `GET /health` at root)

🔒 = requires `Authorization: Bearer <token>` · 🔑 = requires `x-cron-secret` (`cronMiddleware`)

### Auth
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/signup` | | Create an account |
| `POST` | `/auth/signin` | | Sign in and receive a JWT |
| `GET` | `/auth/me` | 🔒 | Get current user profile |

### Content
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/content` | 🔒 | Save a link (auto-generates ML embedding) |
| `GET` | `/content` | 🔒 | List user content newest-first (`?collectionId=` optional) |
| `POST` | `/content/check-similar` | 🔒 | Check for exact or semantically similar saved bookmarks |
| `POST` | `/content/backfill-embeddings` | 🔒 | Backfill ML embeddings for older bookmarks |
| `PUT` / `PATCH` | `/content/:contentId` | 🔒 | Update `title`, `description`, `collectionId`, or `isFavourite` |
| `DELETE` | `/content/:contentId` | 🔒 | Delete a single item and its reminders |
| `POST` | `/content/delete-many` | 🔒 | Bulk delete up to 100 items `{ ids }` and their reminders |
| `GET` | `/content/preview/metadata?url=` | 🔒 | Fetch link preview metadata (YouTube oEmbed + SSRF-safe HTML scrape) |
| `POST` | `/content/import/drive-folder` | 🔒 | Recursively import a public Google Drive folder into a collection |
| `POST` | `/content/share` | 🔒 | Enable or disable whole-brain sharing `{ share: boolean }` |
| `POST` | `/content/save-brain/:shareLink` | 🔒 | Save someone's shared brain into your workspace |
| `GET` | `/content/:shareLink` | | Public read-only view of a shared brain |

### Collections
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/collections` | 🔒 | Create a collection `{ title, icon?, parentId? }` |
| `GET` | `/collections` | 🔒 | List your collections |
| `PATCH` | `/collections/:id` | 🔒 | Update `title`, `icon`, or `parentId` |
| `DELETE` | `/collections/:id` | 🔒 | Recursively delete collection, subfolders, contained items, and their reminders |
| `POST` | `/collections/:id/share` | 🔒 | Enable or revoke collection sharing `{ share: boolean }` |
| `GET` | `/collections/share/:shareHash` | | Public read-only view of a shared collection |
| `POST` | `/collections/save/:shareHash` | 🔒 | Clone a shared collection into your vault |

### Events & Calendar Recall
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/events` | 🔒 | Create a manual event and compute its ML embedding |
| `GET` | `/events` | 🔒 | List events for the signed-in user |
| `GET` | `/events/recommendations` | 🔒 | Get ML bookmark suggestions for the next `N` days (`?days=15`) |
| `GET` | `/events/sync-settings` | 🔒 | Get calendar sync status (without exposing the raw `.ics` URL) |
| `PUT` | `/events/sync-settings` | 🔒 | Save HTTPS `.ics` URL and/or `syncFestivals` toggle and sync |
| `POST` | `/events/sync` | 🔒 | Trigger `.ics` + festival calendar sync |
| `DELETE` | `/events/:id` | 🔒 | Delete an event |

### AI Chat, Reminders, Push, Trending & Jobs
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/chat` | 🔒 | List AI chat conversations |
| `POST` | `/chat` | 🔒 | Send a message (card-aware Gemini SSE stream) |
| `GET` | `/chat/:id` | 🔒 | Fetch a conversation by ID |
| `DELETE` | `/chat/:id` | 🔒 | Delete a conversation |
| `GET` | `/reminders` | 🔒 | List scheduled reminders |
| `POST` | `/reminders` | 🔒 | Create or update a reminder for a card |
| `DELETE` | `/reminders/:id` | 🔒 | Cancel a reminder |
| `GET` | `/notifications/vapid-public-key` | | Get VAPID public key for Web Push subscription |
| `POST` | `/notifications/subscribe` | 🔒 | Save browser push subscription |
| `DELETE` | `/notifications/unsubscribe` | 🔒 | Remove push subscription |
| `POST` | `/notifications/test` | 🔒 | Send a test push notification |
| `GET` | `/trending` | | Fetch trending DEV.to articles |
| `POST` | `/jobs/reminders` | 🔑 | Process due reminders and dispatch Web Push notifications |
| `POST` | `/jobs/inactivity` | 🔑 | Dispatch inactivity re-engagement notifications |

---

## Project Structure

```text
Memora/
├── memora-backend/                        Express 5 + TypeScript + MongoDB API
│   └── src/
│       ├── server.ts                      Connects to MongoDB and starts HTTP server
│       ├── app.ts                         CORS, JSON, /health, and v1 route mounting
│       ├── config/db.config.ts            Mongoose connection
│       ├── middlewares/                   auth.middleware, cron.middleware
│       ├── models/                        user, content, collection, event, reminder, conversation, pushSubscription, link, tags
│       ├── validators/                    Zod v4 schemas (auth, content, collection, event, chat, reminder, notification)
│       ├── modules/                       auth, content, collection, event, chat, reminder, notification, trending, job
│       └── utils/                         embedding, gemini, googleDrive, icsParser, push, safeUrl, hashingLink, validateLink, istTime, keepAlive
│
├── memora-frontend/memora-fe/             React 19 + TypeScript + Vite 8 + Tailwind CSS 4
│   ├── public/sw.js                       Service worker for background Web Push alerts
│   └── src/
│       ├── App.tsx                        Routes (/, /signup, /signin, /dashboard, /trending, /share/...)
│       ├── config.ts                      BACKEND_URL configuration
│       ├── pages/                         landing, signup, signin, dashboard, trending, sharedPage, sharedCollectionPage
│       ├── components/
│       │   ├── ui/                        TopBar, Sidebar, SidebarPreview, Card, EventsDrawer, ReminderPicker, NotificationSettings, CreateContentModal, Toast
│       │   ├── chat/                      ChatPage, ChatMarkdown
│       │   └── collections/               CollectionsHub, FolderTreeDrawer, CollectionModal, ShareCollectionModal, CollectionIcon
│       ├── hooks/                         useContent, useCollections, useEvents, useChat, useReminders, usePushNotifications, useTrending
│       └── types/                         content, collection, chat, reminder
│
└── memora-extension/                      Manifest V3 Chrome / Brave extension
    ├── manifest.json                      Extension permissions and popup config
    ├── background.js                      Service worker communicating with local Memora API & SPA URL notifications
    ├── content.js                         Page/Instagram caption extraction & floating Shadow DOM recall toast
    ├── icons/                             16, 32, 48, 128 px extension icons
    └── popup/                             Sign in, live duplicate check, collection picker, and 1-click save UI
```

---

## Tech Stack

| Layer | Tools |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Axios, `react-markdown`, `remark-gfm`, Service Worker (`sw.js`) |
| **Backend** | Node.js, Express 5, TypeScript, Zod 4, `tsx`, `web-push` |
| **ML & AI** | `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2` 384-d local embeddings), Google Gemini API (SSE streaming) |
| **Database** | MongoDB (Atlas) with Mongoose 9 |
| **Extension** | Chrome / Brave Manifest V3 (Shadow DOM floating toast + popup) |
| **Auth** | `bcrypt` (password hashing), `jsonwebtoken` (JWT) |

---

## Getting Started

### Prerequisites

- Node.js 20.19+ (required by Vite)
- A MongoDB connection string (e.g. MongoDB Atlas)

### 1. Backend

```bash
cd memora-backend
npm install
```

Create `memora-backend/.env`:

```env
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>/<database>
PORT=3000
JWT_SECRET=<any long random string>

# Optional ML / AI / Push / Cron features
ENABLE_EMBEDDINGS=true
GEMINI_API_KEY=<your gemini api key>
GEMINI_MODEL=<gemini model name>
VAPID_PUBLIC_KEY=<web-push vapid public key>
VAPID_PRIVATE_KEY=<web-push vapid private key>
VAPID_SUBJECT=mailto:you@example.com
CRON_SECRET=<secret header for /api/v1/jobs/*>
```

Start the API server (`http://localhost:3000`):

```bash
npm run dev
```

*(Keep `PORT=3000` to match `BACKEND_URL` in `memora-frontend/memora-fe/src/config.ts` and `memora-extension/`.)*

### 2. Frontend

```bash
cd memora-frontend/memora-fe
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Browser Extension (Optional)

1. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `memora-extension/` folder.
3. Click the **Memora** extension icon, sign in with your Memora account, and browse normally—Memora checks for related saved bookmarks automatically (including on Instagram/YouTube SPAs), pops up a floating card when matches exist, and lets you save pages in one click.
