# Memora

**Memora is an intelligent "second brain" for links.** Save the YouTube videos, X/Twitter posts, web articles, and PDFs you want to keep in one place, organize them into nested collections, detect semantically similar bookmarks before saving duplicates, and resurface saved links proactively ahead of upcoming calendar events and festivals.

---

## Why Memora

Useful links end up scattered across browser bookmarks, chat messages, and "watch later" lists. When you need them again—or want to hand them to someone else—they are hard to find.

Memora gives every link an intelligent home:

- **Save & Deduplicate (Local ML):** Save any video, tweet, article, or PDF with automatic link previews, while local embeddings (`Xenova/all-MiniLM-L6-v2`) warn you if you already saved something similar—right inside the dashboard or Chrome/Brave browser extension.
- **Organize:** Sort links into **nested collections & subfolders**, or import an entire Google Drive folder structure automatically.
- **Proactive Calendar Recall:** Connect your personal `.ics` calendar feed and/or public Indian Holidays & Festivals so Memora surfaces relevant saved bookmarks within a **15-day** window before birthdays, exams, trips, and festivals.
- **Annotate & Share:** Take expandable card notes and share any single collection or your whole brain with an unguessable public link (no login required to view).

### Example: organizing & rediscovering links automatically

> Ms. Sharma teaches Class 5 and Class 6, and also saves recipes and event ideas in Memora.
>
> 1. She organizes study material into **📘 Class 5** and **📗 Class 6** and shares only Class 5's public `/share/c/...` link with her students.
> 2. When she searches or browses a topic using the **Memora Extension**, Memora warns her if she already saved a similar video or question bank inside her collections.
> 3. Before an upcoming **🎂 Birthday** or **🪔 Festival** synced from Google Calendar, the **Calendar** drawer surfaces her saved cake recipes, gift links, and decor ideas automatically.

---

## Features

| Feature | Description |
|---|---|
| **Accounts** | Sign up and sign in with a username and password. Passwords are hashed with `bcrypt`, and sessions use JWT (`POST /auth/signup`, `POST /auth/signin`, `GET /auth/me`). |
| **Save & Preview Content** | Save YouTube videos, native videos, X/Twitter posts, PDFs, and web articles (`POST /content`). The backend fetches link previews via `/content/preview/metadata` (with safe fallback titles when sites block automated scrapers). |
| **ML Smart Duplicate Detection** | Generates local 384-d embeddings (`Xenova/all-MiniLM-L6-v2`) and combines semantic similarity, keyword overlap, and collection names to catch near-duplicate links before saving (`POST /content/check-similar`, `POST /content/backfill-embeddings`). |
| **Browser Extension (MV3)** | Chrome/Brave extension (`memora-extension/`) that cleans tab/search titles, flags semantically similar saved bookmarks while browsing, and saves new links directly into Memora. |
| **Calendar Sync & 15-Day ML Recall** | Floating rounded **Calendar** drawer with an interactive month grid, `+ Create` pill, personal HTTPS `.ics` calendar sync (supporting `FREQ=YEARLY` repeats), 1-click Indian Festivals feed, and occasion-aware ML bookmark suggestions for the next 15 days. |
| **In-App Readers & Previews** | Watch YouTube/videos in a modal player, read PDFs/Google Drive files in a full-screen reader, scroll X embeds and click to open compact preview windows, and view uncropped article banners with inline titles. |
| **Card Notes** | Add, view, and edit expandable personal notes right inside every card (`PUT/PATCH /content/:contentId`), with a compact **Notes + Open** row on website and Twitter cards. |
| **Nested Collections & Drive Import** | Group content into custom icon collections with nested subfolders (`parentId`), browse via the **Folder Tree Drawer**, or recursively import public Google Drive folders (`POST /content/import/drive-folder`). |
| **Newest-First Ordering & Bulk Actions** | Newly saved items always appear at the top (`_id` descending), and multi-select bulk delete removes up to 100 items at once (`POST /content/delete-many`). |
| **Share Collection / Whole Brain** | Generate secret `crypto.randomBytes` public links for one collection (`/share/c/:shareHash`) or your entire vault (`/share/:shareLink`), revoke anytime, or clone shared collections/brains into your workspace. |
| **Dashboard UI** | Instant search, type filters, collapsible sidebar (`Ctrl+\`), light & dark themes, pagination, and toast notifications. |

---

## How it works

### The five building blocks

| Block | What it is | Example |
|---|---|---|
| **User** | An account owner (optional private `.ics` sync preferences stored with `select: false`). | `alex` |
| **Content** | One saved link (newest-first) with notes and optional ML vector (`embedding`, `select: false`). | `"DBMS Question Bank"` (PDF) |
| **Collection** | A named folder (optionally nested via `parentId`) with an icon. | `🧠 4th sem` |
| **Event** | A manual or `.ics`-synced calendar date (`birthday`, `festival`, `exam`, `travel`, `work`, `shopping`, `other`). | `"Christmas"` (`festival_ics`) |
| **Share link** | A random URL hash for read-only public sharing. | `/share/c/15ccd74ff616448dd289` |

### How they relate

```mermaid
erDiagram
    USER ||--o{ COLLECTION : owns
    COLLECTION ||--o{ COLLECTION : "nests via parentId"
    USER ||--o{ CONTENT : saves
    COLLECTION |o--o{ CONTENT : contains
    USER ||--o{ EVENT : schedules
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
        string icon "default 📁"
        ObjectId userId
        ObjectId parentId "null = root collection"
        string shareHash "only present while shared"
    }
    CONTENT {
        ObjectId _id
        string link
        string type
        string title
        string description
        ObjectId userId
        ObjectId collectionId "null = General Vault"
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
    LINK {
        string hash
        ObjectId userId
    }
```

In words:

- A **user** owns collections (nested via `parentId`), saved content items, and calendar events.
- Each piece of content belongs to **at most one** collection (`collectionId: null` sits in the General Vault / All Content).
- **Children store parent IDs:** `Content` stores `collectionId`, and subfolders store `parentId` on `Collection`. Moving a card updates a single field.
- Imported calendar events are keyed by `{ userId, source, externalUid }` so background `.ics` refreshes update changed dates cleanly without creating duplicates.

### Content types

`youtube`, `twitter`, `image`, `video`, `article`, `audio`, `pdf`, `shared_brain`

(`shared_brain` represents a saved link to someone else's public shared brain shown under **Shared With Me** in the sidebar.)

---

## Workflows

### 1. Sign up and sign in

```text
POST /api/v1/auth/signup   { username, password }   → account created (bcrypt hash)
POST /api/v1/auth/signin   { username, password }   → { token }
```

The frontend stores the JWT and sends it on protected requests:

```text
Authorization: Bearer <token>
```

### 2. How a protected request travels

```text
Request → router → authMiddleware → Zod validator → controller → Mongoose model → MongoDB
                        │
                        └─ verifies the JWT and sets req.userId
```

Every database query scopes by `userId`, ensuring users can never read, edit, or delete another user's private content, collections, or calendar events.

### 3. ML Duplicate Detection & Backfill

```text
POST /api/v1/content/check-similar       { url?, title, description? }   → { hasSimilar, matches }
POST /api/v1/content/backfill-embeddings {}                              → { processed, updated }
```

- New content automatically generates an ML vector from its title, description, and folder name.
- `check-similar` detects normalized URL matches (`youtu.be` vs `youtube.com/watch?v=`, stripped tracking parameters) as well as hybrid semantic + keyword + folder matches.
- Clicking **⚡ Sync ML** in the Calendar drawer backfills embeddings for older saved bookmarks.

### 4. Calendar Sync & 15-Day Recall

```text
PUT  /api/v1/events/sync-settings    { calendarIcsUrl?, syncFestivals? }
POST /api/v1/events/sync             {}
GET  /api/v1/events/recommendations?days=15
```

- Only public `https://` `.ics` URLs are allowed (SSRF protection blocks localhost and private network ranges).
- `syncFestivals` fetches upcoming holidays/festivals for the next 15 days and removes stale entries outside the window.
- `getUpcomingRecommendations` runs local MiniLM similarity + keyword boosts with a word-boundary occasion check so festival links don't bleed across unrelated holidays.
- The frontend auto-syncs quietly (with a 60-second cooldown) on dashboard load, tab focus, drawer open, and every 5 minutes while visible; offline DNS/network errors preserve cached events cleanly.

### 5. Organize, bulk-delete & share collections

```text
POST   /api/v1/collections              { "title": "4th sem", "icon": "🧠", "parentId": null }
PATCH  /api/v1/content/:contentId       { "collectionId": "<collectionId>" }
POST   /api/v1/content/delete-many      { "ids": ["..."] }
DELETE /api/v1/collections/:id
```

- Deleting a collection **never deletes your saved links**—its items safely move back to General Vault.
- Sharing a collection (`POST /api/v1/collections/:id/share { share: true }`) returns an unguessable `/share/c/<hash>` link; `{ share: false }` revokes it immediately (`404` thereafter).
- Signed-in visitors can save a shared collection (`POST /api/v1/collections/save/:shareHash`) or shared brain (`POST /api/v1/content/save-brain/:shareLink`).

---

## API reference

Base URL: `http://localhost:3000/api/v1`

🔒 means the request requires `Authorization: Bearer <token>`.

### Auth

| Method | Endpoint | | Description |
|---|---|---|---|
| `POST` | `/auth/signup` | | Create an account |
| `POST` | `/auth/signin` | | Sign in and get a JWT |
| `GET` | `/auth/me` | 🔒 | Get the signed-in user's profile |

### Content

| Method | Endpoint | | Description |
|---|---|---|---|
| `POST` | `/content` | 🔒 | Save a link (auto-generates ML embedding; supports `description` & `collectionId`) |
| `GET` | `/content` | 🔒 | List your content newest-first (supports `?collectionId=` filtering) |
| `POST` | `/content/check-similar` | 🔒 | Check for exact or semantically similar saved bookmarks |
| `POST` | `/content/backfill-embeddings` | 🔒 | Generate ML vectors for older saved bookmarks without embeddings |
| `PUT` / `PATCH` | `/content/:contentId` | 🔒 | Update `title`, `description`, or move `collectionId` |
| `DELETE` | `/content/:contentId` | 🔒 | Delete a single item |
| `POST` | `/content/delete-many` | 🔒 | Bulk delete up to 100 items `{ ids }` |
| `GET` | `/content/preview/metadata?url=` | 🔒 | Fetch link preview metadata (with bot-challenge fallback title) |
| `POST` | `/content/import/drive-folder` | 🔒 | Recursively import a public Google Drive folder `{ url, collectionTitle?, maxDepth? }` |
| `POST` | `/content/share` | 🔒 | Enable or disable whole-brain sharing `{ share: boolean }` |
| `POST` | `/content/save-brain/:shareLink` | 🔒 | Save someone's shared brain to your sidebar |
| `GET` | `/content/:shareLink` | | Public read-only view of a shared brain |

### Collections

| Method | Endpoint | | Description |
|---|---|---|---|
| `POST` | `/collections` | 🔒 | Create a collection `{ title, icon?, parentId? }` |
| `GET` | `/collections` | 🔒 | List your collections |
| `PATCH` | `/collections/:id` | 🔒 | Update `title`, `icon`, or `parentId` |
| `DELETE` | `/collections/:id` | 🔒 | Delete a collection (items return safely to General Vault) |
| `POST` | `/collections/:id/share` | 🔒 | Enable or revoke collection sharing `{ share: boolean }` |
| `GET` | `/collections/share/:shareHash` | | Public read-only view of a shared collection |
| `POST` | `/collections/save/:shareHash` | 🔒 | Save/clone a shared collection into your own vault |

### Events & Calendar Recall

| Method | Endpoint | | Description |
|---|---|---|---|
| `POST` | `/events` | 🔒 | Create an upcoming event and compute its ML embedding |
| `GET` | `/events` | 🔒 | List all events belonging to the signed-in user |
| `GET` | `/events/recommendations` | 🔒 | Get ML bookmark suggestions for events in the next `N` days (`?days=15`) |
| `GET` | `/events/sync-settings` | 🔒 | Check calendar sync status without exposing the raw `.ics` URL |
| `PUT` | `/events/sync-settings` | 🔒 | Save HTTPS `.ics` URL and/or `syncFestivals` toggle and sync immediately |
| `POST` | `/events/sync` | 🔒 | Trigger personal + festival `.ics` calendar sync (keeps cache if offline) |
| `DELETE` | `/events/:id` | 🔒 | Delete a saved event |

### Status codes

| Code | Meaning |
|---|---|
| `200` / `201` | Success / created |
| `400` | Validation error (Zod failure, bad ID, wrong type, unsafe `.ics` URL, or duplicate link) |
| `401` | Missing or invalid JWT |
| `404` | Resource not found or not owned by the signed-in user |
| `409` | Conflict (e.g., moving a link into a collection that already contains it) |
| `500` | Server error (logged server-side without leaking internals) |
| `502` | External `.ics` feed unreachable when saving new sync settings |

---

## Project structure

```text
Memora/
├── memora-backend/                        Express 5 + TypeScript + MongoDB API
│   └── src/
│       ├── server.ts                      Connects to MongoDB and starts HTTP server
│       ├── app.ts                         CORS, JSON middleware, and v1 route mounting
│       ├── config/db.config.ts            Mongoose connection
│       ├── middlewares/auth.middleware.ts Verifies JWT and attaches req.userId
│       ├── models/                        user, content, collection, event, link, tags
│       ├── validators/                    Zod v4 schemas (auth, content, collection, event)
│       ├── modules/
│       │   ├── auth/                      signup, signin, me
│       │   ├── content/                   CRUD, bulk delete, ML similarity, Drive import, previews, sharing
│       │   ├── collection/                nested CRUD, share, save shared collection
│       │   └── event/                     events CRUD, .ics sync, 15-day ML recommendations
│       └── utils/                         embedding, icsParser, googleDrive, hashingLink, validateLink
│
├── memora-frontend/memora-fe/             React 19 + TypeScript + Vite + Tailwind CSS 4
│   └── src/
│       ├── App.tsx                        Routes (/, /signup, /signin, /dashboard, /share/...)
│       ├── config.ts                      BACKEND_URL configuration
│       ├── pages/                         landing, signup, signin, dashboard, sharedPage, sharedCollectionPage
│       ├── components/
│       │   ├── ui/                        TopBar, Sidebar, SidebarPreview, Card, EventsDrawer, modals, Toast
│       │   └── collections/               CollectionsHub, FolderTreeDrawer, CollectionModal, ShareCollectionModal
│       ├── hooks/                         useContent, useCollections, useEvents
│       └── types/                         content, collection
│
└── memora-extension/                      Manifest V3 Chrome / Brave extension
    ├── manifest.json                      Extension permissions and popup config
    ├── background.js                      Service worker communicating with local Memora API
    ├── content.js                         Reads page metadata and cleans tab/search suffixes
    └── popup/                             Sign in, live duplicate check, and 1-click save UI
```

---

## Tech stack

| Layer | Tools |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Axios |
| **Backend** | Node.js, Express 5, TypeScript, Zod 4, tsx |
| **ML / NLP** | `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2` local embeddings) |
| **Database** | MongoDB (Atlas) with Mongoose 9 |
| **Extension** | Chrome / Brave Manifest V3 |
| **Auth** | `bcrypt` (password hashing), `jsonwebtoken` (JWT) |

---

## Getting started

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
```

Start the API server (`http://localhost:3000`):

```bash
npm run dev
```

*(Note: Keep `PORT=3000` to match `BACKEND_URL` in `memora-frontend/memora-fe/src/config.ts`.)*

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
3. Click the **Memora** extension icon, sign in with your Memora account, and browse normally—it will automatically check for duplicate/similar bookmarks and let you save pages in one click.
