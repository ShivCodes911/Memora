# flaw.md: Backend API test report

- **Tested on:** 2026-12-13, local server (`npm run dev`) against the real Atlas DB, using 2 throwaway users. All test data was deleted afterwards.
- **What ran:** 200+ requests over all 47 endpoints. For each endpoint: happy path, then bad input (400), no token (401), another user's id (404), duplicates (409), injection `{"$ne":""}`, arrays, huge strings, malformed JSON, and double-clicks (2 requests at once).
- **Tags:**
  - ✅ **Tested**: reproduced with a real request.
  - 📖 **Code review**: found by reading the code, not run.
- **Not run:**
  - The cron jobs with a real secret, because they would push to real users. Only their 401 checks were run.
  - The Drive import happy path (it needs a real Drive folder).
- **Severity:** 🔴 high · 🟠 medium · 🟡 low.

---

## 🔴 High

### 1. `POST /api/v1/events`: a user's 2nd manual event always fails (✅)
- **Case:** create one event, then create another.
- **Result:** the 2nd one gets **500 Internal server error**. Tested with 2 different users, same result.
- **Why:** `models/event.model.ts:31`. In `{userId,source,externalUid}` `{unique,sparse}`, `sparse` only skips a document when **all** the keys are missing. Every manual event has `externalUid` missing (stored as `null`), so the 2nd one is a duplicate (11000).
- **Fix:**
  ```ts
  eventSchema.index({userId:1,source:1,externalUid:1},{unique:true,partialFilterExpression:{externalUid:{$type:"string"}}});
  ```
  Then **drop the old index in Atlas** → Indexes (AGENTS.md section 6, rule 8).

### 2. `GET /api/v1/content/preview/metadata`: SSRF, the server fetches any address (✅)
- **Cases:**
  - `?url=http://127.0.0.1:3000/health` → 200, and the title of the backend's own page comes back.
  - `?url=http://169.254.169.254/latest/meta-data/` (the cloud secrets address) → 200.
- **Why:** the handler fetches whatever URL it gets and follows redirects.
- **Fix:**
  - Check `typeof url==="string"` first.
  - Allow only `http`/`https`.
  - Resolve the host with `dns.lookup` and reject private addresses: `127.*`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`, `0.*`, `::1`, `fc..`, `fd..`, `fe80..`.
  - Use `redirect:"manual"`.

  Put this in a small util, e.g. `utils/safeUrl.util.ts`, and reuse it in #4.

### 3. `GET /preview/metadata`: a bad `%` in the URL crashes the server and shows the stack trace (✅)
- **Case:** `?url=https://example.com/%ZZ.pdf`.
- **Result:** **500 HTML page with the full stack trace and file paths.**
- **Why:** `decodeURIComponent()` throws. It's called again inside the `catch` (around line 645), which has no protection.
- **Fix:**
  ```ts
  const safeDecode=(s:string)=>{ try { return decodeURIComponent(s); } catch { return s; } };
  ```
  Use it everywhere instead of `decodeURIComponent`. Also add the error handler from #5.

### 4. `PUT /api/v1/events/sync-settings`: SSRF check can be bypassed (✅)
- **Cases:**
  - `https://localhost./cal.ics` (trailing dot) and `https://[::1]/cal.ics` → **502**. The URL passed the check and the server tried to fetch it. It should be 400.
  - `localhost`, `10.0.0.1` and `127.0.0.1.nip.io` were blocked correctly.
- **Why:** `utils/icsParser.util.ts` `isSafeIcsUrl` compares the host text only. `[::1]` keeps its brackets, and `localhost.` isn't equal to `"localhost"`. `fetch` also follows redirects.
- **Fix:** reuse the DNS + private-IP check from #2, and add `redirect:"error"` to the calendar `fetch`.

---

## 🟠 Medium

### 5. All routes: malformed JSON, unknown routes and crashes return an **HTML** page, not JSON (✅)
- **Cases:**
  - body `{"username":` → 400 HTML.
  - `GET /api/v1/nope` → 404 HTML.
  - a 2 MB body → 413 HTML.
  - #3 → 500 HTML **with a stack trace**.
- **Why:** `app.ts` has no 404 handler and no error handler.
- **Fix:** at the end of `app.ts`, after all routers:
  ```ts
  // unknown route
  app.use((_req:Request,res:Response)=>{
      return res.status(404).json({
          message:"Route not found"
      })
  });

  // bad JSON / body too big / anything that crashed
  app.use((error:unknown,_req:Request,res:Response,_next:NextFunction)=>{
      if(error instanceof SyntaxError){
          return res.status(400).json({
              message:"Request body must be valid JSON"
          })
      };
      console.error("app error",error);
      return res.status(500).json({
          message:"Internal server error"
      });
  });
  ```
  For the 413 case, you could also check `error.type==="entity.too.large"`.

### 6. `POST /api/v1/auth/signup`: two signups at the same time give 500 "SERVER FAILED :- undefined" (✅)
- **Case:** 2 requests at the same moment with the same new username.
- **Result:** one gets 200, the other gets **500 `SERVER FAILED :- undefined`**.
- **Why:**
  - Both requests pass the `findOne` check, so the 2nd `create` hits the unique index (11000).
  - The catch repeats AGENTS mistake #8: `console.error` returns `undefined`.
  - `signin` has the same catch.
- **Fix** (`auth.controller.ts` catch):
  ```ts
  } catch (error) {
      if(error instanceof mongoose.mongo.MongoServerError && error.code===11000){
          return res.status(409).json({
              message:"user already exists"
          })
      };
      console.error("signup failed",error);
      return res.status(500).json({
          message:"Internal server error"
      });
  }
  ```

### 7. `POST /api/v1/auth/signup`: usernames are case-sensitive (✅)
- **Case:** `qa_x_a` exists, then signing up `QA_X_A` → 200, so a second account is created.
- **Result:** users can create look-alike accounts.
- **Fix:** in the validator, add `.toLowerCase()` after `.trim()`, in both signup and signin.

### 8. `POST /api/v1/content/share`: double-click gives 500 (✅)
- **Case:** 2 `{share:true}` requests at once → 201 + **500**.
- **Fix:** in the catch, on 11000, look up the existing link and return it with 200:
  ```ts
  if(error instanceof mongoose.mongo.MongoServerError && error.code===11000){
      const existing=await linkModel.findOne({userId});
      return res.status(200).json({
          message:"Share link created successfully",
          link:existing?.hash
      })
  };
  ```

### 9. `PATCH` / `PUT /api/v1/content/:id` with no body → 500 (✅)
- **Case:** no body, or a `text/plain` body.
- **Why:** in Express 5, `req.body` is `undefined`, so `const {...}=req.body` crashes.
- **Fix** (`content.controller.ts:117`):
  ```ts
  const {title,description,collectionId,isFavourite}=req.body ?? {};
  ```

### 10. `PATCH /api/v1/content/:id` has no length limits (✅)
- **Case:** a 5000-character title and a 100,000-character description are both saved with 200. Adding content is limited to 200 / 5000.
- **Fix:** inside the existing `typeof` checks:
  ```ts
  if(title.trim().length>200){
      return res.status(400).json({
          message:"Title must be at most 200 characters"
      })
  };
  ```
  Do the same for `description`, with a limit of 5000, and trim it too.

### 11. `POST /api/v1/events`: `eventDate:null` / `true` are saved as 1 Jan 1970 (✅)
- **Case:** `eventDate:null` → 201, stored as `1970-01-01`.
- **Why:** `z.coerce.date()` turns `null`, `true` and `0` into a valid date.
- **Fix** (`event.validator.ts`):
  ```ts
  eventDate:z.union([z.string(),z.number()],{error:"Provide a valid event date"})
      .pipe(z.coerce.date({error:"Provide a valid event date"})),
  ```

### 12. `PUT /events/sync-settings`: a broken calendar URL is saved anyway, then sync fails forever (✅)
- **Case:** `https://example.com/missing.ics` → 502. The settings still show `hasPersonalUrl:true`. After that, `POST /events/sync` → **502 every time**.
- **Why:** `event.controller.ts:512` saves first (`updateOne`) and syncs after.
- **Also:**
  - Both catch blocks send **502 for every error**, even database errors (should be 500).
  - A page that isn't ICS (e.g. a Google login page) parses to `[]`, and the sync then **deletes all cached synced events** (📖).
- **Fix:**
  - Fetch and parse the feed first, and save the URL only if it worked.
  - In the parser, throw if the text doesn't contain `BEGIN:VCALENDAR`.

### 13. `POST /api/v1/notifications/subscribe`: accepts fake keys and has no device limit (✅)
- **Cases:**
  - Keys `{p256dh:"a",auth:"a"}` → 201.
  - One user registered **15 fake devices in a row**.
  - Every `/test` push loops over all of them. Bad rows are never cleaned up, because the error isn't a `WebPushError` (📖).
- **Fix** (`notification.validator.ts`):
  ```ts
  p256dh:z.string().regex(/^[A-Za-z0-9_-]{87}$/,{error:"Invalid push keys"}),
  auth:z.string().regex(/^[A-Za-z0-9_-]{22}$/,{error:"Invalid push keys"}),
  ```
  In the controller, before the upsert:
  ```ts
  const deviceCount=await pushSubscriptionModel.countDocuments({userId});
  if(deviceCount>=10){
      return res.status(400).json({
          message:"Too many devices, turn one off first"
      })
  };
  ```

### 14. `POST /api/v1/chat`: failed requests use up the rate limit (✅)
- **Case:** 10 requests with a conversationId that doesn't exist (404 each). The 11th request → **429**, though no AI call was made.
- **Why:** `isRateLimited` runs before the 404 / 400 checks (`chat.controller.ts:87`).
- **Fix:** move the `isRateLimited(userId)` check to just before the Gemini call, after the ownership checks.

### 15. `POST /api/v1/content`: allows `type:"shared_brain"` (✅)
- **Case:** a normal user can create a fake "shared brain" card → 201.
- **Fix** (`content.validator.ts`): `type:z.enum(contentType).exclude(["shared_brain"])`.

### 16. `POST /api/v1/content` response includes the 384-number `embedding` array (✅)
- **Why:** `select:false` doesn't apply to `create()`. Every add sends about 8 KB of numbers to the browser.
- **Fix:** before responding:
  ```ts
  const {embedding:_embedding,...safeContent}=content.toObject();
  return res.status(201).json({
      message:"Content created SuccessFully",
      content:safeContent
  })
  ```

---

## 🟡 Low

17. **Wrong status codes (✅).** Fix each by changing the number only:
    - `POST /auth/signup` → 200, should be **201**.
    - `POST /content/share` → 201, and `POST /collections/:id/share` → 201. Both should be **200**: turning sharing on is a toggle, not a create.
    - `POST /collections/save/:hash` → 200, and `POST /content/save-brain/:hash` → 200. Both should be **201** when something was created.
    - `POST /reminders` → 201 even when it **replaced** an existing reminder (should be 200).
18. **`PUT /events/sync-settings` with `{}` (✅):** runs a full sync and returns 200. Should be **400 "Nothing to update"**:
    ```ts
    if(calendarIcsUrl===undefined && syncFestivals===undefined){
        return res.status(400).json({
            message:"Nothing to update"
        })
    };
    ```
19. **`POST /content/save-brain/:hash` with your own brain (✅):** returns 200 "This is your own brain!". Should be **400**.
20. **`GET /preview/metadata?url=a&url=b`, or a URL that isn't valid (✅):** returns 200 with a fake "PDF Document" result. Should be 400. Replace `req.query.url as string` with a `typeof` check (this also removes an `as` cast).
21. **`POST /notifications/subscribe` with someone else's endpoint (✅):** user B can re-register A's device endpoint. A then can't unsubscribe it (404). That needs A's secret endpoint URL, so the risk is low. Option: move the endpoint only when `keys.auth` matches.
22. **A token for a deleted user still works (✅):** `GET /content` → 200 (an empty list). `/me` correctly gives 404. There's no delete-account endpoint today, so this is only a problem later.
23. **`authMiddleware` (📖):** if `JWT_SECRET` is missing, every request gets 401 "invalid token" and nothing is logged. Check it first and return 500 with a log.
24. **`POST /jobs/reminders` run twice at the same time (📖):** both runs read the same pending reminders, so users get **duplicate pushes**. Fix: claim the reminders first (`updateMany` `status:"pending"` → `"sending"`), then push.
25. **`DELETE /collections/:id` (📖):** subfolders from a Drive import keep `parentId` pointing to the deleted collection. Fix: `updateMany({userId,parentId:id},{$set:{parentId:null}})`.
26. **Saving a shared collection or brain (📖):** copies the owner's `tags` ids into the other user's notes. Fix: `tags:[]`.
27. **`GET /events/recommendations` with `ENABLE_EMBEDDINGS=false` (production) (📖):** without embeddings, the keyword score maxes out at 0.28, below the 0.35 threshold, so **suggestions are always empty**. Fix: lower the threshold when `!embeddingsEnabled()`.
28. **No rate limit on `POST /auth/signin` (📖):** passwords can be brute-forced. `express-rate-limit` is already planned in `plan.md`.
29. **Unbounded work (📖):**
    - `save-brain`, collection save, `backfill-embeddings` and calendar sync loop over every item, with no cap.
    - `fetchMetadata` and calendar `response.text()` read any size.

    Fix: add `.limit(...)` / `.slice(0,500)`, and stop reading after about 1 MB.

---

## ✅ Passed (no change needed)
- **Auth:** checks (401 for no, garbage, expired or wrong-key tokens, and for wrong password and unknown user alike), `$ne` injection blocked, password never returned, bcrypt 72-character limit.
- **Ownership:** every "another user's id" test returned **404** and changed nothing (content, collections, events, reminders, chat, push).
- **Content:** `javascript:` and `data:` links blocked; duplicates give 409; bad ids give 400; `delete-many` limits work.
- **Collections:** share on/off works and the old link returns 404; the public view leaks no `userId` or `shareHash`; deleting a collection moves its notes to Home.
- **Chat:** streaming works end to end; message limits; `{$ne}` rejected; other users' chats give 404.
- **Other:** reminders validation (days 1–365, integer); cron secret check; trending cache (2nd call instant).
