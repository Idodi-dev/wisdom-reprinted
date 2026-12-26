# Community Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Readers can sign in, vote on whether a quote fits its story, and comment on quotes and stories. Votes order the quotes within each side.

**Architecture:** The site stays static on GitHub Pages. A Supabase project holds accounts, votes and comments, and the browser may only call named database functions. A daily rebuild downloads the scores and bakes the order into the pages.

**Tech Stack:** The existing Astro 7, TypeScript, Vitest and Playwright setup, plus `@supabase/supabase-js` 2.121 and, for tests only, `@electric-sql/pglite` 0.6 (Postgres inside the test run).

**Spec:** `docs/superpowers/specs/2026-12-25-community-design.md`

## At a glance

| Part | Tasks | Ends with |
|---|---|---|
| 1. Votes and accounts | 1 to 7 | A pull request to approve |
| 2. Comments | 8 to 11 | A pull request to approve |

Steps marked **OWNER** need the owner. Work stops there until they answer. Tasks 1 to 5 need nothing from them.

## Global Constraints

- Branch `community` for Part 1 and `comments` for Part 2. Only the owner's approval merges to `main`. Nothing here launches the site.
- With `PUBLIC_COMMUNITY_URL` or `PUBLIC_COMMUNITY_KEY` missing, no vote, comment or sign-in control, page or link is built.
- Votes never compare, move or label sides. The question is always "Does this quote fit the story?" with "Fits" and "Doesn't fit". Never "upvote", "like" or "agree".
- Numbers from the spec: 10 votes before a quote can move; names 3 to 24 characters; comments 1 to 1,000 characters; 3 waiting comments; 10 comments an hour; 10 reports a day; recheck list below 40%.
- Tables live in the `private` schema. The browser gets execute rights on named functions only. Every function sets `search_path = ''` and starts by checking `auth.uid()` where it needs a member.
- Supabase grants new functions to everyone by default, so every function is revoked from `public, anon, authenticated` before its own grant.
- Only the publishable key (`sb_publishable_...`) is ever used. The secret key and database password never enter the project, the chat or GitHub.
- The owner's email address never appears on the site or in the project. Contact is the `ISSUES` link.
- Member text is written to the page with `textContent`, never as HTML.
- Existing rules hold: links go through `href()`, no pop-ups, pages readable without JavaScript, no sideways scrolling at 360 pixels, axe passes in light and dark, touch targets at least 24 pixels.

## Review Focus

1. **The service is down, paused or blocked by an ad blocker:** the story reads as before, in our order, and the vote area says "Voting isn't available right now." (Task 5)
2. **Two quick presses, or the same person in two tabs:** one vote, and the last press wins. (Tasks 3 and 5)
3. **A signed-out reader votes, signs in, and comes back:** same quote, vote counted once, even after pressing Back. (Task 6)
4. **A comment holding HTML, emoji or a 300-letter word:** shown as plain text, with no sideways scrolling. (Task 9)
5. **Someone reports everything, or keeps reporting a cleared comment:** reports stop at 10 a day, and cleared comments stay up. (Task 8)

---

## Part 1: votes and accounts

### Task 1: Order quotes by score

**Files:**
- Create: `src/lib/ranking.ts`, `tests/unit/ranking.test.ts`, `tests/e2e/content/scores.json`
- Modify: `src/lib/content.ts`, `src/pages/stories/[id].astro`, `src/components/StoryCard.astro`, `playwright.config.ts`, `.gitignore`

**Interfaces:**
- Produces:
  - `type Score = { story: string; quote: string; fits: number; total: number }`
  - `fitScore(fits: number, total: number): number`: lower end of the Wilson range, z = 1.96; 0 when `total` is 0
  - `orderReplies<T extends { quote: string }>(replies: T[], scores: Map<string, Score>): T[]`, keyed by quote id
  - `getScores(storyId: string): Map<string, Score>` in `content.ts`, read from `process.env.SCORES_FILE ?? '.scores.json'`; an empty map when the file is missing or unreadable

- [ ] **Step 1: Write the failing tests**

```ts
const scores = (...rows: [string, number, number][]) =>
  new Map(rows.map(([quote, fits, total]) => [quote, { story: 's', quote, fits, total }]));
const order = (ids: string, map: Map<string, Score>) =>
  orderReplies([...ids].map((quote) => ({ quote })), map).map((reply) => reply.quote).join('');

test('a few votes do not beat many', () => {
  expect(fitScore(9, 10)).toBeCloseTo(0.596, 3);
  expect(fitScore(85, 100)).toBeCloseTo(0.767, 3);
  expect(fitScore(0, 0)).toBe(0);
});
test('quotes under 10 votes keep their place', () => {
  expect(order('abc', scores(['a', 10, 20], ['b', 9, 9], ['c', 18, 20]))).toBe('cba');
});
test('without votes, or with a tie, our order stands', () => {
  expect(order('abc', new Map())).toBe('abc');
  expect(order('abc', scores(['a', 10, 20], ['c', 10, 20]))).toBe('abc');
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/ranking.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `ranking.ts` and `getScores`.** Collect the positions of quotes with 10 or more votes, sort those quotes by `fitScore` (ties by original position), and put them back in those positions.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Write the failing browser test.** Set `SCORES_FILE=tests/e2e/content/scores.json` in `playwright.config.ts`, with scores that move the second quote of one sample side to first. Assert that the story page and its homepage card both show that quote first, and that the side headings keep their order.
- [ ] **Step 6: Use `orderReplies` for each group** in the story page and `StoryCard`. Add `.scores.json` to `.gitignore`.
- [ ] **Step 7: Run** `npm test` and `npx playwright test`. Expected: all pass.
- [ ] **Step 8: Commit** "Order quotes by reader scores".

### Task 2: Fetch the scores each day

**Files:**
- Create: `scripts/fetch-scores.ts`, `tests/unit/fetch-scores.test.ts`
- Modify: `.github/workflows/deploy.yml`, `package.json` (script `scores`)

**Interfaces:**
- Consumes: `Score` from Task 1; database function `quote_scores` from Task 3
- Produces: `readScores(body: unknown): Score[]` (keeps only well-formed rows) and `needsRecheck(scores: Score[]): Score[]` (10 or more votes, under 40% fits)

- [ ] **Step 1: Write the failing tests**

```ts
test('broken rows are dropped', () => {
  const good = { story: 's', quote: 'q', fits: 3, total: 4 };
  expect(readScores([good, { ...good, fits: 5 }, { ...good, total: '4' }, null])).toEqual([good]);
  expect(readScores({ message: 'paused' })).toEqual([]);
});
test('poorly rated quotes are listed for a second look', () => {
  const row = (fits: number, total: number) => ({ story: 's', quote: `${fits}/${total}`, fits, total });
  expect(needsRecheck([row(3, 10), row(4, 10), row(0, 9)]).map((s) => s.quote)).toEqual(['3/10']);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The script posts to `${PUBLIC_COMMUNITY_URL}/rest/v1/rpc/quote_scores` with the `apikey` header and a 15-second limit, writes `.scores.json`, and prints the recheck list. Any failure prints a warning, writes `[]` and exits 0, so a paused service never blocks publishing. It uses only what Node includes.
- [ ] **Step 4: Run them again.** Expected: PASS. Then run `npm run scores` with no settings. Expected: a warning, `[]` in the file, exit 0.
- [ ] **Step 5: Edit `deploy.yml`.** Run `node scripts/fetch-scores.ts` before the build, and pass both `PUBLIC_COMMUNITY_*` values from GitHub repository variables. Add the daily schedule (`cron: '17 9 * * *'`) as a comment that says to turn it on at launch.
- [ ] **Step 6: Commit** "Fetch reader scores before each build".

### Task 3: Database rules for members and votes

**Files:**
- Create: `supabase/migrations/0001_members_and_votes.sql`, `tests/unit/database.ts` (helper), `tests/unit/votes.test.ts`

**Interfaces:**
- Produces, callable by signed-in people unless noted:

```
join_site(p_name text, p_is_13 boolean) returns void
my_account() returns table (name text, can_review boolean, blocked boolean)   -- no row until they join
cast_vote(p_story text, p_quote text, p_fits boolean) returns table (fits int, total int)   -- null takes the vote back
my_votes(p_story text) returns table (quote text, fits boolean)
delete_my_account() returns void
quote_scores(p_story text default null) returns table (story text, quote text, fits int, total int)   -- anyone
```

- Errors are raised with exactly these messages: `not_signed_in`, `not_member`, `blocked`, `bad_name`, `name_taken`, `too_young`, `bad_request`, `too_many`
- `database.ts`: `openDatabase()` runs every migration in order on a fresh PGlite database, after creating `anon`, `authenticated`, `auth.users`, `auth.uid()` and Supabase's default grants. `as(userId | null, sql, params?)` runs one query as that person and returns rows, or throws the message above.

- [ ] **Step 1: Write the failing tests**, one behavior each:
  - Joining: a good name works. `Al`, `bad  name`, `<b>x</b>` and 25 letters give `bad_name`. `ANNA` after `anna` gives `name_taken`. `thomas jefferson` gives `name_taken`. `p_is_13 = false` gives `too_young` and creates no member.
  - Every person in `content/people` and "Wisdom Reprinted" is in the reserved list.
  - Voting: a second vote by the same person replaces the first (`total` stays 1). Null removes it. Signed out gives `not_signed_in`. Without joining gives `not_member`. A blocked member gives `blocked`, and their votes leave the totals. An id outside `^[a-z0-9-]{1,100}$` gives `bad_request`. A 501st vote gives `too_many`.
  - `my_votes` returns only the caller's votes.
  - Deleting an account removes the person, their name and their votes. It also works for someone who signed in but never joined.
  - Nobody reads tables directly: as `anon` and as `authenticated`, `select * from private.members` and `private.votes` are refused.
  - Every function in `public` is on the list above, and only `quote_scores` runs as `anon`. Query `pg_proc` with `has_function_privilege`, so a new function without a grant decision fails the test.
- [ ] **Step 2: Run** `npx vitest run tests/unit/votes.test.ts`. Expected: FAIL, migration not found.
- [ ] **Step 3: Write the migration.** Tables: `private.members (user_id pk → auth.users on delete cascade, name, approved, blocked, can_review, joined_at)` with a unique index on `lower(name)`; `private.reserved_names (name)`; `private.votes (user_id → members on delete cascade, story, quote, fits, primary key (user_id, story, quote))`. `cast_vote` uses `insert ... on conflict do update`, so simultaneous presses can't add two votes.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit** "Add database rules for members and votes".

### Task 4: Connect the pages to the service

**Files:**
- Create: `src/lib/community/config.ts`, `src/lib/community/api.ts`, `src/lib/community/session.ts`, `tests/unit/community.test.ts`, `tests/e2e/service.ts` (stand-in service)
- Modify: `package.json`, `playwright.config.ts`

**Interfaces:**
- Produces:
  - `communityConfig(env): { url: string; key: string } | undefined` and `community`, its value for this build
  - `call<T>(name: string, args?: object): Promise<T>` in `api.ts`: plain `fetch` with an 8-second limit, sending the session token when there is one. Throws `CommunityError` with `code` set to a message from Task 3, or `unavailable`
  - `message(code: string): string`: the sentence a reader sees for each code
  - `session.ts`: `hasSession(): boolean` (reads storage only, loads nothing), `signIn(): Promise<void>`, `signOut(): Promise<void>`, `finishSignIn(): Promise<boolean>`, `token(): Promise<string | undefined>`. These load `@supabase/supabase-js` on demand, with `flowType: 'pkce'`, `storageKey: 'wisdom-session'` and `redirectTo` set to the Account page
  - `service.ts`: `startService(page, state?)` answers `http://community.test/**` from memory, and `signedIn(page, name?)` stores an unexpired session

- [ ] **Step 1: Write the failing unit tests.** `communityConfig` is `undefined` when either value is missing or blank. `call` maps `{ message: 'name_taken' }` to that code, and maps a network failure, a timeout and an HTML error page to `unavailable`. Every code from Task 3 has its own `message`.
- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement**, and give the Playwright build `PUBLIC_COMMUNITY_URL=http://community.test` and a test key.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Connect pages to the community service".

### Task 5: The vote buttons

**Files:**
- Create: `src/components/FitVote.astro`, `src/lib/community/votes.ts`, `tests/e2e/votes.spec.ts`
- Modify: `src/components/Reply.astro`, `tests/e2e/quality.spec.ts`

**Interfaces:**
- Consumes: `community`, `call`, `hasSession`, `message` from Task 4
- Produces: a `fieldset` per quote with `data-story` and `data-quote`; `PENDING = 'wisdom-pending-vote'`, a sessionStorage entry `{ story, quote, fits, returnTo }` that Task 6 reads

- [ ] **Step 1: Write the failing browser tests**
  - Scores show as "41 of 52 readers say it fits", "1 of 1 reader says it fits" and "No votes yet".
  - Pressing "Fits" sets `aria-pressed="true"` and changes the count. Pressing "Doesn't fit" switches it. Pressing it again clears it. The quote does not move.
  - Two quick presses send requests one at a time, and the page ends on the last choice.
  - With the service answering 503, the area reads "Voting isn't available right now." and the story's quotes are all there.
  - A signed-out page loads no file containing `supabase`.
  - Without JavaScript, no vote area shows.
  - At 360 pixels both buttons are at least 24 pixels tall, with no sideways scrolling. axe passes in light and dark.
- [ ] **Step 2: Run** `npx playwright test votes`. Expected: FAIL, no vote area.
- [ ] **Step 3: Implement.** One `quote_scores` request per story, sent when the first quote nears the screen. Results are announced through one polite live region. The area gets `data-pagefind-ignore`.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Run** `npm run build` with no community settings, then `grep -rl "fit the story" dist`. Expected: no files.
- [ ] **Step 6: Commit** "Let readers vote on whether a quote fits".

### Task 6: Accounts and privacy

**Files:**
- Create: `src/pages/account.astro`, `src/pages/privacy.astro`, `src/lib/community/account.ts`, `tests/e2e/account.spec.ts`
- Modify: `src/layouts/Base.astro`, `src/styles/global.css`, `src/pages/about.astro`, `tests/e2e/quality.spec.ts`

**Interfaces:**
- Consumes: `session.ts`, `call`, `PENDING`
- Produces: the `/account/` page, which is the only sign-in return address

- [ ] **Step 1: Write the failing browser tests**
  - Signed out: "Continue with Google", and a link to the privacy page.
  - First time: a public name field and an "I'm 13 or older" box. A taken name shows its message beside the field and keeps what was typed. "Cancel and remove my sign-in" deletes the record for anyone who doesn't want to join, or is under 13.
  - Joined: the name, "Sign out" and "Delete my account". Deleting asks for a second press on "Yes, delete it", then says what was removed.
  - A waiting vote is cast once after joining, then the reader returns to that quote. Pressing Back and Forward does not cast it again.
  - `returnTo` pointing to another site is ignored.
  - Turning Google's screen down returns to a page that says sign-in was cancelled.
  - The masthead shows "Sign in" or "Account". At 360 pixels it stays on one row, with "How we choose" left to the footer.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Both pages use `<meta name="robots" content="noindex">` for Account only. The privacy page covers the four points in the spec. "How we choose" gains "What votes do", under 100 words.
- [ ] **Step 4: Run all tests and** `npm run build`. Expected: PASS, and no Account page without the settings.
- [ ] **Step 5: Commit** "Add accounts and a privacy page".

### Task 7: Try it for real, then the first pull request

- [ ] **Step 1: OWNER. Create the Supabase project** in a US region, and save the database password themselves.
- [ ] **Step 2: OWNER. Create the Google sign-in** in Google Cloud: web client, Supabase's callback address, basic scopes only (name, email address), then publish it so it isn't limited to test users. Paste the client id and secret straight into Supabase.
- [ ] **Step 3: OWNER. Paste the migration** into Supabase's SQL editor and run it. Add the local and public Account page addresses to the allowed return addresses.
- [ ] **Step 4: Save the project address and publishable key** in `.env` (ignored by git) and as GitHub repository variables.
- [ ] **Step 5: OWNER. Sign in, vote, and delete a test account** in the local preview. The builder confirms from outside that the tables are refused and that `quote_scores` answers. Deleting relies on database rights that only the real project can confirm.
- [ ] **Step 6: Check whether the daily request keeps the free project awake** in Supabase's current documentation, and tell the owner either way.
- [ ] **Step 7: Open the pull request.** Stop for the owner's approval.

---

## Part 2: comments

### Task 8: Database rules for comments

**Files:**
- Create: `supabase/migrations/0002_comments.sql`, `tests/unit/comments.test.ts`

**Interfaces:**
- Produces, for signed-in people unless noted. `p_quote` is null for a comment on the story itself:

```
list_comments(p_story text, p_quote text default null)
  returns table (id bigint, parent bigint, name text, body text, posted timestamptz, status text, mine boolean)   -- anyone
comment_counts(p_story text) returns table (quote text, total int)   -- anyone
add_comment(p_story text, p_quote text, p_parent bigint, p_body text) returns text   -- 'shown' or 'waiting'
remove_my_comment(p_id bigint) returns void
report_comment(p_id bigint) returns void
review_queue() returns table (id bigint, story text, quote text, name text, body text, posted timestamptz, reason text)   -- 'new' or 'reported'
review_comment(p_id bigint, p_decision text) returns void   -- 'approve', 'remove' or 'block'
```

- Adds the error `not_reviewer`. Statuses are `waiting`, `shown`, `reported` and `removed`.

- [ ] **Step 1: Write the failing tests**
  - A first comment is `waiting`, and only its author sees it. After approval it shows for everyone, and that member's next comment is `shown` at once.
  - A 4th waiting comment and an 11th in an hour give `too_many`. Blank text and 1,001 characters give `bad_request`.
  - A reply to a reply, or to a comment on another quote or story, gives `bad_request`.
  - One report hides a comment. After approval it returns, and another report leaves it up. An 11th report in a day gives `too_many`.
  - Removing a comment with replies leaves a `removed` row with no name or body. Without replies, no row is listed.
  - Deleting an account does the same to its comments, and other people's replies stay.
  - `block` removes that member's waiting and reported comments, and their next comment gives `blocked`.
  - Each review function gives `not_reviewer` to an ordinary member. The function list test from Task 3 covers the new names.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write the migration.** `private.comments.user_id` is set to null when a member goes. `cleared` records that the owner has approved a comment. Limits count rows inside the function, holding a per-member advisory lock so parallel requests can't pass them.
- [ ] **Step 4: Run all unit tests.** Expected: PASS.
- [ ] **Step 5: Commit** "Add database rules for comments".

### Task 9: Comments on quotes and stories

**Files:**
- Create: `src/components/Comments.astro`, `src/lib/community/comments.ts`, `src/pages/comment-rules.astro`, `tests/e2e/comments.spec.ts`
- Modify: `src/components/Reply.astro`, `src/pages/stories/[id].astro`, `src/pages/privacy.astro`, `tests/e2e/service.ts`

**Interfaces:**
- Consumes: Task 8's functions through `call`
- Produces: `<Comments story={string} quote={string | undefined} />`, a closed `<details>` that loads when opened

- [ ] **Step 1: Write the failing browser tests**
  - The heading reads "Comments (6)", and nothing loads until it is opened.
  - Posting shows "Your comment is waiting for review" or adds it to the list, and moves focus to it. A failure keeps the typed text.
  - Signed out, the form is replaced by a "Sign in to comment" link that returns to the same quote.
  - `<img src=x onerror=...>`, emoji and a 300-letter word appear as text at 360 pixels, with no sideways scrolling.
  - Reporting says "Thanks. It's hidden until we look at it." Only the author sees "Delete".
  - A removed comment with replies reads "Comment removed".
  - Person pages have no comments. axe passes with comments open, in light and dark.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The story's comments sit above "More stories". The rules page has at most six short rules, linked beside the form.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit** "Add comments on quotes and stories".

### Task 10: The review page

**Files:**
- Create: `src/pages/review.astro`, `src/lib/community/review.ts`, `tests/e2e/review.spec.ts`
- Modify: `src/pages/account.astro`

- [ ] **Step 1: Write the failing browser tests.** The reviewer sees each comment with its story, quote and reason, and "Approve", "Remove" and "Remove and block". Blocking asks for a second press. Finishing the list reads "Nothing to review". Anyone else sees "This page is only for the site's owner", and no comment is requested. The Account page shows the owner "Review comments (3)".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `noindex`, and no link outside the Account page.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit** "Add a page for reviewing comments".

### Task 11: Try it for real, then the second pull request

- [ ] **Step 1: OWNER. Run the second migration**, then the one-line command that makes their own account the reviewer.
- [ ] **Step 2: OWNER. Post, reply, report, approve and remove** a test comment in the local preview.
- [ ] **Step 3: Run every check:** `npm test`, `npm run build`, `npx playwright test`, and the build without community settings.
- [ ] **Step 4: Run one fresh review of the whole branch**, with the Review Focus list. Fix what matters, with a failing test first.
- [ ] **Step 5: Open the pull request.** Stop for the owner's approval.
