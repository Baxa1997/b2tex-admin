# B2Tex portal (`admin/`)

Next.js 16 + React 19 + TypeScript app with the three B2Tex panels:

| Panel | URL | Who |
|---|---|---|
| Manufacturer | `/maker/...` | Uzbek factories (sellers) |
| Buyer | `/buyer/...` | International buyers |
| Admin | `/admin/...` | B2Tex moderators and admins |

The UI is a port of the prototype in `../b2tex-artifacts/portal/index.html`. Some screens run on the backend (ucode) and the rest still on mock data; "Connecting ucode" below lists which.

## Run

```bash
npm install
npm run dev        # http://localhost:3001  (sign-in page)
npm run typecheck
npm run build
```

Sign in with a demo user: emails and passwords are in `../ucode/accounts.local.json`, written by `node ucode/seed.mjs` (see [`../ucode/README.md`](../ucode/README.md)).

Environment: copy `.env.example` to `.env.local` and fill in the values.

```
NEXT_PUBLIC_LANDING_URL=http://localhost:3000
UCODE_API_URL=https://api.admin.u-code.io
UCODE_AUTH_URL=https://api.auth.u-code.io
UCODE_API_KEY=            # ucode's "App id"; server-side only
SESSION_SECRET=           # openssl rand -base64 48
FILES_SECRET=             # openssl rand -base64 48
# optional: email (see "Email" below)
PORTAL_URL=               # the address people open the portal at
SMTP_HOST=  SMTP_PORT=  SMTP_USER=  SMTP_PASS=
MAIL_FROM=                # B2Tex <no-reply@your-domain>
```

- `UCODE_API_KEY` can create and delete tables and reset passwords, so it must never get a `NEXT_PUBLIC_` name.
- `SESSION_SECRET` signs the session cookie. Changing it signs everyone out.
- `FILES_SECRET` encrypts uploaded files. Keep a copy somewhere safe and use the same value on every server: without it the files already uploaded cannot be read. See "Uploaded files" below.

### Deploying

The live portal is https://b2tex-portal.ucode.co (ucode hosting) and the website is https://b2tex.ucode.co.

- The server reads `UCODE_*`, `SESSION_SECRET`, `FILES_SECRET` and `PORTAL_URL` when it starts, not when it is built. After changing one of them in the hosting's vault, restart or redeploy the app: until then it keeps the old values.
- `NEXT_PUBLIC_LANDING_URL` is read when the app is built. A production build without it links to https://b2tex.ucode.co.
- After a deployment open `/api/health`. It answers `"ok": true` when the server has what it needs, and otherwise names the setting that is missing or too short (never its value). Sign-in answering "temporarily unavailable" for a right password, and "wrong email or password" for a wrong one, means `SESSION_SECRET` did not reach the server.

## Structure

```
src/
  proxy.ts                   keeps signed-out visitors out, sends users to their own panel
  app/                       Next.js routes
    login/                   sign-in page
    welcome/                 set a first password through an invite link
    api/auth/                login, logout, me, forgot (ask for a new password), password (change one's own)
    api/health/              whether the server got its settings (no values shown); open it after a deployment
    api/invite/              who an invite link is for; set the password
    api/passport/            the signed-in manufacturer's passport: fields, lists, applications
    api/factories/           factories as other companies see them: the catalog and map list, a buyer's view of one, unlocking, the buyer's certificate base
    api/files/               upload a document or photo; read or remove a file
    api/audit/               the signed-in manufacturer's audit: values and evidence
    api/requests/            requests between a buyer and a factory: list, send, chat, offer, decline, an order on the offer, files, the menu count
    api/company/             a buyer company's own profile: read it, save it
    api/team/                a company's own people: list, invite, a password link, name / position / role, remove, the menu count
    api/admin/passwords/     for staff: who waits for a password link, making one, putting a request aside
    api/admin/templates/     for staff: the tender specification templates: list, add, save, delete
    api/dashboard/           the figures of the signed-in user's dashboard that its lists do not hold (manufacturer, staff)
    api/certificates/        a factory's certificates: list, add, change, send, take back, delete, the file, the menu count; for staff: confirm, return, withdraw
    api/news/                news: the feed, one article (a reader is counted once), like and save; for staff: write, change, publish, unpublish, archive, delete
    api/exhibitions/         the exhibitions calendar; a manufacturer's stand request, a buyer's guest registration, saving an event; for staff: add, change, publish, cancel, delete, decide on a stand, the menu count
    api/gold/                the Gold Base: the list (closed contacts without company or contact details), opening a contact for tokens; for staff: add, change, show, hide, delete, import
    api/tokens/              the company's wallet: balance, history, asking for a pack, cancelling the request
    api/tenders/             tenders: list, publish, one tender, proposals and the buyer's decisions, files, the menu count, the templates a buyer can use
    api/orders/              orders: list, start from an awarded tender, one order, a lot and what each side does on it, files, the menu count (an order from a request starts in api/requests/)
    api/admin/               waitlist (with its menu count), manufacturers, buyers, verification requests, files, audit standard, tokens (moderators only)
    [role]/layout.tsx        portal shell for maker | buyer | admin
    [role]/[view]/[[...rest]] renders the module for /{role}/{view}/{...rest}
  server/                    server-only code; never import from a client component
    ucode.ts                 ucode client (holds the API key)
    api.ts                   route(), rawRoute(): session, panel and same-site checks for route handlers
    auth.ts                  signIn(), getMe(), roles in a company, every write to a person's row (updateUser)
    session.ts               the signed session cookie
    http.ts                  json(), sameOrigin(), allow() rate limit
    orgs.ts                  companies, the moderator's status of a manufacturer
    passport.ts              passport edits (fields and lists) and their moderation
    sections.ts              the passport's lists: checking rows, publishing, IECA grades
    files.ts                 uploaded files: checks, encryption, who may open or remove them
    upload.ts                reading an upload form, with its limits
    audit.ts                 the audit standard and companies' values against it
    makerAudit.ts            what a manufacturer sees on "Audit"
    verification.ts          verification requests, stages and history, phone checks, decisions
    factories.ts             what other companies see of a factory: who is listed, buyer anonymity, unlocking, the certificate base
    requests.ts              requests between a buyer and a factory: who sees what, chat, offer, decline, an order on the offer, files
    tokens.ts                wallets and the token ledger: charging without double spending, top-up requests, corrections
    buyers.ts                buyer companies as staff see them: the list, one company's card, blocking
    team.ts                  a company's own people: inviting a colleague, roles, the last administrator, removing
    company.ts               a buyer company's own profile: checking and saving it, its change history, carrying a new name to its requests, tenders and orders
    tenders.ts               tenders and proposals: who sees what, sealed proposals, samples, the award, closing, files
    templates.ts             the tender specification templates: what one may hold, starting the table, saving by version
    dashboard.ts             the dashboards' summaries: a manufacturer's own figures, and the platform's for staff
    certificates.ts          a factory's certificates: adding and sending, the moderator's decision, the file, and what the passport, the catalog and tenders read of them
    news.ts                  news articles: who reads what, counting a reader once, likes, writing and publishing
    exhibitions.ts           the exhibitions calendar, stand requests and guest registrations: who sees what, the last stand given once
    marks.ts                 what one user saved, read or liked (exhibitions, articles)
    gold.ts                  the Gold Base: what a factory gets of a closed and of an opened contact, the charge for opening, the staff's contacts and the import
    orders.ts                orders, lots and stage reports: who sees what, closing a stage, lays, approval, discrepancy (with B2Tex's note and decision), the buyer's rating, history, files
    queue.ts                 inOrder(): one piece of work at a time per key, for writes that must not overlap
    waitlist.ts              applications; approval creates the company and the account
    invite.ts                invite and password links, setting a password through one
    mail.ts                  the letters that carry those links (SMTP), in three languages
    passwords.ts             forgetting, resetting and changing a password; whose password is the portal's to set
    manufacturers.ts         the moderator's view of one manufacturer
  core/                      shell and app-wide logic
    api.ts                   api(), useApi(), messageOf(): calls to /api from screens
    Shell.tsx                top bar, ticker, sidebar, modal/toast hosts, tour
    nav.ts                   sidebar menu per panel, view slugs, locked sections
    registry.tsx             which module component renders each view
    route.tsx                useRoute(), href(), sameId()
    tokens.tsx               useBalance(), the token packs, the "Not enough tokens" dialog
    factory.ts               useFactoryAccess(): buyer anonymity in the screens that still show sample data (services)
    store/                   shared zustand stores (see "State")
  ui/                        UI kit (prototype markup, same CSS classes)
    list/                    ListView (table/kanban/timeline/calendar), DetailPage
    Async.tsx                Loading (the skeleton shown while data loads) and LoadError
    Dropdown.tsx             the dropdown of the list filters and of the language choice (LangMenu.tsx)
    motion.ts                the short animation of a page opening and of content replacing a skeleton
  modules/<feature>/         one folder per feature (tenders, tracking, ...)
  data/
    reference.ts, types.ts   shared reference data and domain types
    backend.ts               shapes of what /api returns (Company, Passport, Application, ...)
    factories.ts             shapes of what /api/factories returns, and the price of opening a passport
    tokens.ts                shapes of what /api/tokens returns, the packs and the welcome bonus
    buyers.ts                shapes of what /api/admin/buyers returns, and a buyer's statuses
    company.ts               a buyer company's own profile: its fields, the company types, the change history
    team.ts                  a company's people as /api/team returns them, the two roles and their names
    tenders.ts               shapes of what /api/tenders returns, the tender rules and lists, the specification templates
    orders.ts                shapes of what /api/orders returns, the 11 stages and the fields of each stage's report
    passport.ts              the passport's lists and the rules for files, for server and screens
    audit.ts                 the audit standard's shapes and the trust rating rule
    seed/*.json              mock data exported from the prototype
    uz-map.json              Uzbekistan region outlines (SVG paths) and pins
  i18n/                      translator (EN source → RU/UZ dictionary)
  styles/portal.css          prototype stylesheet, kept verbatim
  styles/app.css             additions (sign-in page)
```

## Modules

| Folder (`src/modules/`) | Screens |
|---|---|
| `dashboard` | **On the backend:** the three dashboards. The manufacturer's and the buyer's count from their own tenders, requests and orders; the manufacturer's passport card and the whole admin page come from `/api/dashboard` |
| `map` | **On the backend:** production map (all panels): region → city → factory, passport pop-up, viewer of published photos. Cities and districts of a region still come from the sample settings |
| `tenders` | **On the backend:** the buyer's tenders and the page of one with its proposals and decisions (`/buyer/tenders`), the 3-step "new tender" form (`/buyer/new-tender`), the factory's current and own tenders with the proposal form (`/maker/tenders`), every tender for staff (`/admin/tenders`). `Brief.tsx` holds what the three share. The TZ template editor in Settings (`TzTemplatesSettings.tsx`, its data in `templates.ts`; `/api/admin/templates`) |
| `requests` | **On the backend:** requests between a buyer and a factory in all three panels (`/buyer/requests`, `/maker/requests`, `/admin/requests`): the list, the request page with chat, offer, decline, files and the order placed on an offer ("Place order", "Confirm order"). The "Send request" dialog (`openSendRequest`) opens from a factory's passport and from the map |
| `tracking` | Orders, their lots and the 11 production stages: the factory's stage reports, cutting lays and bundles, files, the buyer's approval or discrepancy, staff verification, B2Tex's note and decision on a discrepancy, the list of orders that need B2Tex, the buyer's rating of a completed order (`/maker/tracking`, `/buyer/tracking`, `/admin/orders`; data from `/api/orders`) |
| `stock` | Stock Place for makers and buyers with the escrow flow |
| `companies` | **On the backend:** maker passport with all its sections (`/maker/profile`), maker audit (`/maker/audit`), admin manufacturers, admin verification queue (`/admin/audit`). The buyer's catalog and its view of a factory (`/buyer/manufacturers`). Admin buyers (`/admin/buyers`): the list and a buyer's card with its profile and the profile's history, its application, opened passports, requests, tokens and users. The buyer's own company form (`/buyer/company`, data from `/api/company`) |
| `waitlist` | **On the backend:** admin waitlist: applications from the website, approval into a company and an account, invite links |
| `team` | **On the backend:** Users & roles for manufacturers and buyers (`/maker/team`, `/buyer/team`; data from `/api/team`): the company's people, inviting a colleague, a fresh invite link, name / position / role, removing; the Roles tab explains the two fixed roles |
| `certificates` | **On the backend:** the factory's certificates with their page and form (`/maker/certificates`) and the moderator's list and decisions (`/admin/certificates`); data from `/api/certificates`. The buyer's Certificate base (`/buyer/certificates`): listed factories by their valid certificates, from `/api/factories/certificates` |
| `events` | **On the backend:** the exhibitions calendar for manufacturers and buyers with the page of one event, the stand request and the guest registration (`/maker/events`, `/buyer/events`), and the staff's calendar with the event form, stand requests and guests (`/admin/events`); data from `/api/exhibitions` |
| `news` | **On the backend:** the news feed and the article page for manufacturers and buyers (`/maker/news`, `/buyer/news`), and the staff's list with the article form and page (`/admin/news`); data from `/api/news` |
| `hunt` | TexHunter (vacancies and CVs) for makers and buyers |
| `gold` | **On the backend:** the Gold Base for audited manufacturers (`/maker/gold`): buyer contacts, closed until opened for tokens; and for staff (`/admin/gold`): the contacts, the form, the CSV import, who opened what; data from `/api/gold` |
| `logistics`, `services`, `help` | Logistics catalog, extra services, help centre |
| `tokens` | **On the backend:** the company's wallet (`/buyer/tokens`, `/maker/tokens`): balance and history, and for buyers the packs and their top-up requests. Admin → Tokens (`/admin/tokens`): wallets, ledger, top-ups, balance corrections |
| `chat` | Admin omnichannel inbox (Telegram / WhatsApp / email) |
| `cms` | Admin content engine and its pages: StockPlace merchants, logistics, TexHunter |
| `settings` | Admin settings: directories, trees, stages, custom fields, roles and permissions, ticker, audit log. **On the backend:** the audit standard (`/admin/settings/astd`) |

Each module keeps its mock data in its own `store.ts` (zustand), and every action that will call the backend carries a `// ucode:` comment naming the table or endpoint.

## Conventions

**Routing.** URLs are `/{role}/{view}/{...rest}`. A module reads the route with `useRoute()`:

```tsx
const { role, view, rest, link, go } = useRoute();
if (rest[0]) return <DetailPage config={cfg} id={rest[0]} />;
<Link href={link("tenders", "TN-1187")}>…</Link>   // /buyer/tenders/TN-1187
```

Compare URL ids with `sameId(rest[0], x.id)`. Add a new screen in `core/nav.ts` (menu) and `core/registry.tsx` (component).

**Pages.** Wrap every screen in `<Page eyebrow title sub actions>`; use `bare` when the content draws its own header and `full` for full-width (maps).

**Lists.** Use `<ListView config={…} />` for any list of records: it gives search, sort, filters and Table / Kanban / Timeline / Calendar modes. Records that have `id`, `st` (status), `c` (tone), `d` (date) and `d0` (start) need no extra accessors. Use `<DetailPage>` for a default item page and `<RecordPage>` for admin record cards with tabs.

**Dialogs and messages.** `openModal(<ModalFrame title footer>…</ModalFrame>, { wide })`, `closeModal()`, `toast("Saved")`. A dialog is a component with its own state.

**Tabs.** `const [tab, setTab] = useTab("key", "default")` + `<Tabs>`; the choice survives navigation.

**Tokens.** The server takes them as part of the action that costs them: `withWallet(orgId, (wallet) => wallet.take(price, { kind, ref, … }))` in `server/tokens.ts`. A screen just calls the action; when it fails, `notEnough(error)` from `core/tokens.tsx` opens the top-up dialog if the server answered `not_enough_tokens`. Call `refreshWallet()` afterwards so the top bar follows.

**Buyer anonymity.** On backend screens the server keeps it: for a factory a buyer has not opened, `/api/factories` sends no name (`name: null`), and `<FactoryName f={…} />` shows "Factory T-xxxx" in its place. Sample screens use `useFactoryAccess().name(f)`, which reads the opened factories from the signed-in profile.

**State.** Shared stores in `core/store/`:

| Store | Holds |
|---|---|
| `auth` | the signed-in user and organisation from `/api/auth/me` (`useAuth`, not persisted) |
| `session` | maker status (`mst`) and the last view of each panel (persisted); `useOrg(role)` returns the user's organisation |
| `wallet` | the company's token wallet from `/api/tokens` (`useWallet`, `refreshWallet()`; not persisted, the balance lives on the server) |
| `ui` | modal, toast, tabs, list preferences, global search, tour |
| `log` | audit log, `addLog(user, action)` |
| `chats` | chat threads (`<Chat thread title role />`) |
| `cms` | admin content collections (merchants, logistics, vacancies, CVs) |
| `records` | child tables of a record in the content engine |
| `counts` | live numbers for the menu badges: requests, tenders, orders, password requests, certificates, and for staff the stand requests and the waitlist applications that wait |
| `settings` | admin settings tables (tickers, regions, industries, audit standard, stages, …) |

Feature state lives in `modules/<feature>/store.ts`, seeded from `data/seed/*.json`.

**Translations.** Write UI text in plain English, exactly as in the prototype: the English text is the dictionary key (`i18n/dictionary.json`, 3,800+ strings with Russian and Uzbek). `<DomTranslator />` translates rendered text and the `placeholder`, `title`, `aria-label` attributes in place. It never touches what a person types into a field.
- Build text that mixes values and words as one string: `` {`${n} items`} ``, not `{n} items`. That way it matches the `{0} items` dictionary entry.
- Always give `<option>` an explicit `value`, because the visible text gets translated.
- Mark names, logins and codes with `data-noi18n` so they are never translated.
- New strings: add `"English": ["Русский", "O‘zbekcha"]` to the dictionary.
- One English text has one translation, whatever screen it is on. Before reusing a short label, check what the dictionary says for it: "Open" is the status of a tender there, so the link that opens a file is "Open file".

**Styling.** Reuse the prototype classes (`card`, `btn m`, `pill ok`, `g g3`, `kv`, …) from `styles/portal.css`. Put new styles in `styles/app.css`.

## Sign-in and sessions

1. `app/login` posts the email and password to `POST /api/auth/login`.
2. The server finds the user's row in the ucode table `portal_user`, asks ucode to check the password, and maps the user's ucode kind to a panel: `MANUFACTURER` → maker, `BUYER` → buyer, `STAFF` → admin.
3. It sets the cookie `b2tex_session`: a signed token holding the user id, panel and organisation id. The cookie is httpOnly, so page scripts cannot read it, and lasts 7 days.
4. `proxy.ts` checks the cookie on every page request. No cookie: redirect to `/login?next=…`. Another panel's address: redirect to the user's own panel.
5. The Shell loads `GET /api/auth/me` and shows the user and organisation. `POST /api/auth/logout` removes the cookie.

Rules for new server code:

- **Check the session in every route handler that returns or changes data**: `const session = await readSession()` from `server/session.ts`. The proxy does not cover `/api`.
- **Take the user and organisation from the session**, never from the request body.
- **Call `sameOrigin(req)` first in every POST handler**, so another site cannot act for a signed-in user.
- **Never send a `portal_user` row to the browser as it is**: it contains the password hash. Build a reply with the fields needed, as `getMe()` does.

Limits: sign-in is limited per visitor and per account (see `api/auth/login/route.ts`). The counters live in memory, so they protect one server process. A blocked organisation is refused at sign-in and on the next page load; a user blocked in ucode is refused at their next sign-in.

How people get an account: they apply on the website, a moderator approves the application in Admin → Waitlist, and the portal creates their company and account. Nobody is given a password: the person gets an invite link, which opens `/welcome`, works once and for 7 days, and sets the first password. With email set up the portal mails the link itself, in the language of the application; without it the moderator copies the link from the screen and sends it. Demo users come from `../ucode/seed.mjs`.

An administrator of a company invites its further people the same way, in Users & roles (see "Things to know" below); B2Tex staff are not involved.

A person who forgot their password presses "Forgot your password?" on the sign-in page (`/forgot`). With email set up they are mailed a link at once. Without it this leaves a request: an administrator of the person's company sees it in Users & roles, B2Tex staff in Admin → Password requests, and either makes a password link and passes it on. A signed-in person changes their own password from the profile menu. See "Things to know" below.

**Email.** `server/mail.ts` sends four letters (approved application, colleague added, first password, new password), each with one link and never a password, in English, Russian or Uzbek. Sending is on when `SMTP_HOST`, `MAIL_FROM` and `PORTAL_URL` are set; any mail service that speaks SMTP works. While it is off, or when a letter cannot be sent, the screens show the link to whoever made it, as before. Links in letters are built on `PORTAL_URL`, never on the request, so a forged request cannot point a letter at another site. "Forgot your password?" answers before it does its work, so the answer takes equally long for every address. A person whose email already had a ucode account gets a letter without a link: the portal does not set that password (see "Things to know").

If the applicant's email already has a ucode account (ucode shares one account per email across all its projects), the portal links it and sets no password: the person signs in with the password they already have.

## Screens on backend data

A screen that shows backend data follows these rules:

- **Real data only.** No generated or seed values on it. The sample factories have real rows too (written by `../ucode/seed.mjs`), so a screen never needs to know that a company is a sample.
- **Load with `useApi`, write with `api`** (`core/api.ts`). Show `<Loading />` and `<LoadError />` while there is no data, and `toast(messageOf(e))` when a write fails. A write answers with the screen's new state: put it in with `setData`.
- **`<Loading />` is a skeleton, not a text.** It draws grey shapes where the content will be: `kind="list"` for a list screen, `kind="dash"` for a dashboard, and by itself the outline of a page when it stands directly in the page, or a few lines inside a card or a dialog (`ui/Async.tsx`). Whatever takes its place fades in, and every page opens with a short fade (`core/ViewOutlet.tsx`); both are skipped for people who ask their system for less motion. The frame has its own skeleton while the signed-in user loads (`ShellSkeleton` in `core/Shell.tsx`).
- **No text twice on a screen.** The menu names the section, so a page has no small label above its title that repeats the menu group (`eyebrow` is for a record's kind and code, or a back link). A card that is the whole content of a tab or of a card's side section has no heading of the same name: `ListView`, `CmsList`, `ChildTable` and `SectionTable` take `noHead`, and `TableCard` works without `title`. A record's header shows its status once (the status control, when there is one), and a card on a board does not repeat the name of its column. The frame shows the organisation once, in the top bar.
- **Fields.** Every input, select, date and textarea carries the class `in`; its look (height, arrow, calendar icon, focus ring, autofill) is set once in `styles/app.css`. A form keeps the native `<select className="in">`. Where a control must be compact (the filter pills of a list, the language choice) use `<Dropdown>` (`ui/Dropdown.tsx`): a native select is always as wide as its longest option.
- **Pass `live` to `<Page>` or `<RecordPage>`**, so the footer does not call the page sample data.
- **Wrap text people typed in `<bdi data-noi18n>`** (names, addresses, comments), so it is not translated. Use `<bdi>`, not `<span>`: inside key/value cards the stylesheet styles every span as a label.
- **Add every new UI string to `i18n/dictionary.json`**, including the messages in `core/api.ts`. Text with a date or number is looked up with `{0}` in its place (`"Applied {0}"`).

On the server, a route handler is one call to `route()` (`server/api.ts`):

```ts
export const POST = route<{ id: string }>(["admin"], async ({ me, params, body }) => {
  return { request: await decide(params.id, me, body) }; // answered as { ok: true, request }
});
```

`route()` refuses requests from other sites, checks the session and the panel, and reads the user again from ucode, so a removed or blocked account loses access at once. Inside, validate every input, take the user and organisation from `me`, and `throw fail("code")` for an error the screen should explain. `rawRoute()` does the same checks for a handler that builds its own answer (a file download).

## Uploaded files

Documents, photos and audit evidence go through `server/files.ts`. The rules it keeps:

- **ucode's file storage is open to anyone who knows its address**, so a file is encrypted before it is stored there (AES-256-GCM, key derived from `FILES_SECRET`), under a name that says nothing. The storage address stays on the server.
- **Browsers get a file only from `GET /api/files/{id}`**: B2Tex staff, and the people of the company it belongs to. Anyone else is told it does not exist.
- **The content decides the type, not the name.** Accepted: PDF, JPEG, PNG, WebP, DOCX, XLSX, up to 10 MB. The size is refused from the request's declared length, before the upload is read.
- **A photo is written again as JPEG**: turned upright, at most 2400 px, without the camera's data (place, device), plus a small preview.
- **Each file is moderated on its own**: a company's upload waits as pending; a file added by staff is approved at once.
- **A company cannot remove what is on record**: a verified document or audit evidence. Staff can. New evidence for an audit value replaces the file sent before, unless staff already verified that one.

Send a file from a screen with `api("/api/files", { form })`; see `modules/companies/Files.tsx`.

## The trust rating

`auditScores()` in `data/audit.ts` counts it, for the server and the screens alike:

- An indicator scores by its confirmation status: Documented 100, Confirmed by audit 85, Declared by factory 50, Not confirmed 0. An indicator that is not filled in scores 0.
- A block's rating is the average of its indicators.
- The overall rating is the average of the blocks, weighted by the blocks' weights. Blocks without a weight are left out of it; when no block has a weight, every indicator counts the same.

## Connecting ucode

The data model and setup scripts are in [`../ucode/`](../ucode/); how ucode behaves is in [`../docs/ucode-api.md`](../docs/ucode-api.md).

| On the backend | Still mock data |
|---|---|
| Sign-in, sessions, the signed-in user and organisation | |
| The dashboards of the three panels | Page views of a passport, and money held in escrow (neither exists yet, so the dashboards no longer show them) |
| Admin → Waitlist, approval, invite links | |
| Users & roles (maker, buyer): the company's people, invites by link, administrator and member, removing | Roles of a company's own with rights per section (the prototype's matrix) |
| Maker → Company & verification: every passport section (fields and lists, moderated), photos and documents, applying for verification or audit | |
| Maker → Audit: values and evidence per indicator, the request's stages and history | |
| Maker → My certificates and Admin → Certificates: adding a certificate with its file, moderation, the passport's certificate list. Buyer → Certificate base | |
| Admin → Manufacturers: status, passport and file moderation, audit checks, IECA grades, requests, users | Stock, content |
| Admin → Audit: verification queue, stages, phone checks, history, decisions | The other settings tables |
| Admin → Settings → Audit standard | Payments (a token pack is confirmed by hand) |
| Tokens: wallets and history, the charge for opening a passport or a Gold Base contact, top-up requests of buyers and audited manufacturers, Admin → Tokens | Settings → Tokens (its table of rules changes nothing) |
| Gold Base: the contacts staff keep and import, what an audited factory sees of a closed and an opened contact, opening for tokens | An import history; XLSX files (CSV only) |
| Admin → Buyers: the list, a buyer's card (profile and its history, application, opened passports, requests, tenders, tokens, users), blocking | A buyer's Stock Place orders, messaging a company |
| Buyer → My company: the company's profile and the contact person's name and position, the change history | |
| Buyer → Manufacturers: the catalog, a factory's summary, opening its passport, the full published passport | |
| Production map in all three panels, with the passport pop-up | |
| Requests in all three panels: sending from a factory's passport or the map, chat, offer, decline, files, placing an order on an offer and confirming it, the menu badge | |
| Tenders in all three panels: publishing from a template, proposals with files, samples, rejecting, choosing the winner, closing, the menu badge, the tender figures on the buyer's and the factory's dashboard | Charging the 1% fee (it is counted and shown) |
| Orders and production tracking in all three panels: the order an award or a confirmed request starts, lots, stage reports, lays and bundles, files, approval and discrepancy, verification, B2Tex settling a discrepancy and moving a deadline, the buyer's rating, cancelling, the menu badge, the order tracker on the dashboards | Payments and escrow on an order; shipments beyond the factory's own report; reopening a closed stage; a factory's answer to a rating |
| News in all three panels: articles in up to three languages, drafts, publishing, archive, readers and likes counted, saved articles | Pictures of an article (it gets a drawing by its category) |
| Exhibitions in all three panels: the calendar, an event's page with its programme, stand requests and their confirmation, guest registrations, saved exhibitions, the menu badge for staff | Paying for a stand; delegation support and the Expo Assistant of the prototype (both removed until there is something behind them) |

Things to know about the connected part:

- **Passport edits are held until approved.** A manufacturer's edits of fields and lists wait in one batch (`passport_change`) and reach the published passport only when a moderator approves them. Saving again after sending takes the batch back to draft. A list is saved and approved whole.
- **Only the manufacturer edits its passport.** A moderator approves or returns edits, moderates files, records audit checks and grades IECA modules, but does not change a factory's fields or lists.
- **A moderator's decision takes effect at once.** Setting a factory to verified or audited opens the closed sections of its panel on the next page load; blocking a company signs its users out.
- **Changing the audit standard changes every company's rating.** Deleting an indicator deletes the values companies have for it.
- **A factory is listed once its capacity is confirmed.** Buyers and other manufacturers see only verified and audited factories that are not blocked: in the catalog, on the map, anywhere. B2Tex staff also see the ones on basic registration. The rule is `isListed()` in `server/factories.ts`.
- **Buyer anonymity is kept on the server.** Until a buyer company opens a factory's passport, every answer about that factory is a summary: place, specialisation, figures, valid certificates, trust rating. It holds no name, contacts, export markets, lists or photos, so a screen has nothing to hide. Opening is recorded per buyer company (`factory_unlock`) and gives the whole company the published passport: confirmed audit values but not declared ones, published photos but no documents.
- **Opening a passport costs 3 tokens, taken on the server.** `unlockFactory()` takes `UNLOCK_PRICE` from the buyer company's wallet and then records the opening. A wallet that is short gets `not_enough_tokens` (HTTP 402, with the balance and the price) and nothing opens. Opening the same factory again costs nothing.
- **A balance is a sum, not a stored number.** Every change is a row of `token_entry`, and a balance is the sum of the company's rows. ucode has no transactions, so `server/tokens.ts` does the work of one: one piece of work at a time per wallet (`withWallet`, a queue in the server process), a second read after each charge that removes the charge if the balance fell below zero, and a `ref` on rows that must exist once (a passport is paid for once, a top-up credited once). Move tokens only through the `wallet` that `withWallet` hands out.
- **Tokens come in three ways.** The welcome bonus (10, when B2Tex approves the application), a top-up request that B2Tex confirms once the payment has arrived (Admin → Tokens → Top-ups), and corrections by staff with a reason the company reads in its history. No payment provider is connected, so nothing is charged to a card.
- **A manufacturer spends tokens in the Gold Base, once it is audited.** Every manufacturer has a wallet with the welcome bonus and its history. Only an audited one can open Gold Base contacts, so only an audited one is offered packs (`requestTopUp()` answers `audit_required` to the others).
- **A closed Gold Base contact names nobody.** `/api/gold` gives an audited factory the buyer type, country, what the buyer looks for, its volume and the day B2Tex checked it. The company, person, email, phone and website are `null` until the factory opens the contact (`forFactory()` in `server/gold.ts`), so a screen has nothing to hide. A manufacturer that is not audited gets 403 `audit_required`; buyers have no access at all, and the Gold Base is not the portal's own buyers.
- **Opening a contact costs 5 tokens, taken on the server.** `openContact()` takes `GOLD_PRICE` (`data/gold.ts`) from the factory's wallet and records the opening in one step, the same way a passport is opened: a contact is paid for once however often the request is repeated, and a short wallet gets `not_enough_tokens` and opens nothing. An opening holds for the whole company.
- **A paid contact is never taken away.** Staff can hide a contact (it stays with the factories that opened it) but cannot delete one that a factory has opened (`has_opens`). Changing a contact changes what those factories read.
- **Contacts are imported from CSV, read in the browser.** Staff match the file's columns to the contact's fields; the rows go to `POST /api/gold/import`, 200 at most, and each is checked like a contact typed by hand. Duplicates by email are skipped, refused rows are named by their number in the file, and imported contacts start hidden. No import history is kept: each contact remembers the file it came from.
- **Prices are constants in code.** `UNLOCK_PRICE` (`data/factories.ts`), `GOLD_PRICE` (`data/gold.ts`), `WELCOME_BONUS` and `TOKEN_PACKS` (`data/tokens.ts`). The table under Settings → Tokens is sample data and changes nothing. `ucode/seed.mjs` repeats the bonus and the price for the demo data.
- **The trust rating shown in lists is kept on the company.** `organisation.trust_rating` is counted again when one of the company's audit values changes, and for every company after the standard changes (`refreshAllRatings()`, which runs after the answer is sent, and `refreshStale()`, which catches up whatever is left the next time the catalog is listed).
- **A buyer writes only to a factory it has opened.** "Send request" appears on a factory's passport and in its map pop-up once the buyer's company has opened that passport; the server refuses anything else (`factory_locked`). A factory gets requests once its capacity is confirmed; before that its section stays closed (`locked`).
- **A company has two roles, and always an administrator.** `portal_user.company_role` is `admin` or `member`. An administrator invites colleagues, makes fresh invite links, sets roles and removes people (`server/team.ts`); for a buyer company it also changes the company's part of My company. A member works in every section, sees the people and corrects their own name and position. The company's first person is its administrator (set on approval). A row made before roles existed gets its role the first time one of the company's people is asked for (`peopleOf()` in `server/auth.ts`): the one who joined first becomes the administrator when there is none. `me.user.manager` tells the screens; the server asks the row. The last administrator who can sign in cannot step down, and nobody removes themselves.
- **A colleague is invited like an applicant is approved.** Without email set up the administrator gets a link to pass on, which works once and for 7 days, and can make a fresh one (once the person has a password, such a link sets a new one: see the next points). If the email already had a ucode account, no link is made and the person signs in with the password they have (`account_state` on the row says which). One portal user per email, whatever the company (`user_exists`); 30 people per company.
- **A person is looked up among the asker's own company's people only.** `/api/team/{id}` with another company's person answers 404, for administrators too. Changes to one company's people run one at a time (the `team:` queue), so two administrators cannot each remove or demote the other at the same moment.
- **A password link is an invite link.** For a person who already has a password it sets a new one (`/welcome` says so); the old password works until the link is used, so a link made by mistake locks nobody out. Making a link answers the person's request. Nobody makes a link for themselves: a company administrator makes one for a colleague, staff for anyone (also from the Users tab of a company's card).
- **Setting a password ends the person's other sessions.** `sessions_from` on the row is set whenever a password is set (through a link or by "Change password"), and `getMe()` refuses a session that began before it. The browser that set the password gets a fresh session.
- **"Forgot your password?" answers the same for every email**, whether or not it has an account, and is limited per visitor and per address (`api/auth/forgot/route.ts`). A request is one flag on the person's row (`reset_state` = `asked`).
- **Only passwords the portal owns are ever set.** If a person's email had a ucode account before they joined, that password is ucode's (shared with its other projects): no link is made and "Change password" refuses (`password_elsewhere`). `madeByPortal()` in `server/passwords.ts` decides, from `account_state` on the row or, for a person who came through an application, from the application.
- **ucode's account calls stumble now and then, and the portal tries again.** For a moment after ucode registers an account or sets a password it refuses a write to that person's row, so every such write goes through `updateUser()` (`server/auth.ts`), which retries. Registration itself can fail with "user not found" for a good request: `registerPerson()` (`server/waitlist.ts`) tries three times and accepts a row that appeared anyway. At sign-in, "not found" for a person whose row exists is asked once more. Details in `docs/ucode-api.md`.
- **Removing a person deletes their row.** Their session stops at the next request and they cannot sign in; ucode unlinks the account from the project. What they did keeps their name (names are copied where something is recorded).
- **A buyer's profile is saved at once, and every save is kept.** Buyer → My company writes to the company's `organisation` row (an administrator of the company only) and to the signed-in person's own `portal_user` row (name and position only; the email is the sign-in and is not changed there). There is no moderation: each save adds a `company_change` row with what changed, by whom and why, shown under the form and on the buyer's card in Admin → Buyers. The company always comes from the session (`server/company.ts`).
- **A new company name needs a reason and cannot be another company's.** Names are compared without case, spaces and punctuation, against every company on the portal (`name_taken`). The name and country are copied onto the company's requests, tenders, orders and opened passports, so a change of either is written to those rows too (`carryOver()`); factories then read the new name on what they already had.
- **Who sees a request.** The buyer company that sent it, the factory it was sent to, and B2Tex staff, who read every request and its chat but change nothing. For anyone else it does not exist (404). The rule is `isParty()` in `server/requests.ts`.
- **A request has six states.** `new`, then `negotiating` after the factory's first message, `offer` once the factory sends terms (sending again replaces them), `ordering` while an order the buyer placed waits for the factory, `ordered` once the factory has confirmed it, or `declined` with a reason. Declined is final: no more messages, offers or files from either side. A request is free and has no escrow. In ucode the request's own `status` stays one of new, negotiating, offer and declined; the order has its own column (`order_state`), and `statusOf()` in `server/requests.ts` puts the two together.
- **An order on an offer is agreed in numbers.** An offer's price and lead time are free text, so the buyer places the order as pieces, a price a piece in US dollars and days to shipping ("Place order" on the offer; it can be changed or withdrawn until the factory answers). The factory confirms exactly the numbers on its screen: the confirmation carries them, and if the buyer has changed them meanwhile it is refused (`order_changed`). Confirming calls `orderForRequest()` (`server/orders.ts`): one `trade_order` per request, one lot of the request's product, planned over the days to shipping, with the request's delivery terms and the offer's payment terms. After that the request takes no new offer, decline or order (`request_ordered`); its chat and files stay open, because an order has no chat of its own. Declining a request drops an order that was waiting on it.
- **Whatever decides a request runs one at a time.** An offer, a decline, an order, its withdrawal and its confirmation go through `decide()` in `server/requests.ts`: one queue per request (`queue.ts`), and the row is read again inside it.
- **New messages arrive by asking again.** ucode cannot push to a browser, so an open request page asks every 15 seconds and the menu badge every minute, both only while the page is in front. Opening a request marks it as read for that side (`buyer_unread` / `maker_unread` on the request).
- **Files of a request** are stored encrypted like every upload and served only through `/api/requests/{code}/files/{id}`, to the two sides and staff. Each side may attach 5 and remove its own while the request is open.
- **The chat lines the portal writes itself** ("Request created", "Offer sent", "File attached") are fixed English phrases stored as text, so they translate like the rest of the screen. Do not change their wording without changing the dictionary and the stored rows.
- **Lists never translate what people typed.** A column with names or products says `typed: true`, and a list whose title is typed says `titleTyped: true` (`ui/list/types.ts`); the filter choices, the timeline and the calendar then show the text as written.
- **A buyer's figures are counted, not stored.** Admin → Buyers shows how many passports a company opened, how many requests it sent and its tokens by counting `factory_unlock`, `buyer_request` and `token_entry` rows (`server/buyers.ts`), so the list cannot disagree with the other screens. The list reads those tables whole; give the company row counters when there are thousands of buyers.
- **A buyer is "Invited" until someone there sets a password.** The status is not stored: a company is invited while every one of its users still has an unused invite link (`invite_nonce` set, `activated_at` empty). A new link is made on the application's page in the waitlist.
- **Blocking a buyer** (the card's "Block buyer", with a reason only staff see) sets `organisation.status` to `blocked` and records who, when and why. Its people are signed out on their next request and refused at sign-in; factories still read its requests but cannot write to them (`buyer_unavailable`), though they can decline. Unblocking undoes all of it. Nothing is deleted either way.
- **The buyer card has no Stock Place orders or "Message" button.** Those parts still run on sample data; they come back when they are connected.
- **A tender goes through stages that follow from the clock.** `collecting` until its deadline, then `review`; `awarded` once the buyer picks a winner, or `closed` without one. Only `open`, `awarded` and `closed` are stored: nothing has to run when a deadline passes (`stageOf()` in `server/tenders.ts`). Deadlines are entered and shown in Tashkent time (UTC+5), whatever the reader's own clock.
- **Only buyers publish tenders, and verified and audited factories answer.** The list of passport statuses that may answer is `ANSWER_STATUSES` in `data/tenders.ts`: leave only "audited" there to let audited factories alone answer, and change the sentences that say "Verified and audited factories" (the two list pages and the tour). A tender can also ask for a certificate: a factory answers only if its published passport holds a valid one of that type (`holdsCertificate()`).
- **Proposals are sealed until the deadline.** Until then a factory sends, changes and withdraws its proposal (one per factory), and the buyer gets their number only: no terms, no files. After the deadline nothing in a proposal or in the brief changes any more. B2Tex staff read proposals at any time.
- **A factory never sees another factory's proposal.** It gets how many proposals there are and how many were asked for a sample, its own proposal, and whether it won. It does not get the winner's name or price.
- **A factory's name stays hidden in a proposal until the buyer opens its passport**, as in the catalog: the buyer sees its number, passport colour, city and rating, and everything the proposal says (terms, comment, files). The winner's passport must be open before it can be chosen (`passport_required`): a deal needs both sides known, as a request does.
- **The award is one write.** `tender.winner_proposal_id` says who won; every other proposal counts as rejected from then on, whatever its own row says (`statusOf()`), so an award that is interrupted half-way still reads right. Decisions on one tender run one at a time (`inOrder()` in `server/queue.ts`), and so do one factory's writes to its proposal.
- **The 1% fee is counted, not charged.** `TENDER_FEE` in `data/tenders.ts` times the winning price times the quantity, shown to the buyer and to staff. No payment provider is connected, so nothing is taken.
- **The specification templates live in ucode, and staff edit them.** Settings → Tender TZ templates reads and writes the table `tender_template` (`server/templates.ts`); every change is saved at once, as the whole template. A template is shown to buyers or hidden; a new one starts hidden. While the table is empty the portal fills it, once, with the five templates it ships with (`data/seed/TZT.json`); the last template cannot be deleted. A tender keeps its own copy of the specification (the template's sections with the buyer's values and ticks), so a later change of a template does not change a tender.
- **Two guards on a template's version.** Each save names the version the editor loaded, and is refused when somebody else has saved since (`template_changed`), so two people editing at once cannot quietly undo each other. And the "new tender" form keeps its values by position, so it sends the version it was filled in for: when staff changed the template meanwhile the tender is refused (`form_changed`), the form loads the new template and asks the buyer to check the specification before publishing.
- **The tender and order tests publish from the template `mpolo`** ("Men's polo") as the portal ships it. If you change that template in Settings, their expectations no longer hold.
- **Certificates have one home.** A factory's certificates are rows of the table `certificate` (`server/certificates.ts`), each with its number, issuer, dates and an encrypted file. The factory keeps a draft, sends it, and may take it back; a moderator confirms it or returns it with a note, and can withdraw a confirmation later. Nothing is copied: the passport's certificate list is the confirmed rows (`passportCertificates()`, read in `sections.ts`), and the catalog and the tender rule count the confirmed ones that have not expired (`validCertificatesOf()`). The passport's own list can no longer be typed in (`section_managed`).
- **A moderator confirms the version it read.** Confirming names the moment the certificate was sent (`sentAt`); a certificate taken back, changed and sent again meanwhile answers `certificate_changed`. ucode keeps a moment to the second, which is the limit of this guard.
- **The certificate's file is for the factory and for staff.** Buyers get the name, number, issuer and last day of a confirmed certificate once they have opened the passport, never the file. A confirmed certificate cannot be changed: the factory adds the renewed one as a new certificate and deletes the old one when it likes. An expired one stays on the passport, marked, and stops counting.
- **The buyer's Certificate base names nothing a registry could look up.** `certificateBase()` (`server/factories.ts`) lists the listed factories that hold a valid certificate. For a factory the buyer's company has not opened, the answer holds the kind of each certificate, that it is valid (or expires within 60 days) and the day B2Tex checked it; the factory's name and each certificate's number, issuer and last day are left out, because issuers' public registries list holders by exactly these. They come once the passport is open. A returned, unconfirmed or expired certificate is not in the base at all.
- **The dashboards count, they do not store.** A manufacturer's and a buyer's dashboard count from the lists their own screens load (`/api/tenders`, `/api/requests`, `/api/orders`). `GET /api/dashboard` (`server/dashboard.ts`) adds what no list holds: for a manufacturer how many buyer companies opened its passport, its trust rating, its certificates and what is on moderation; for B2Tex staff the companies by passport and region, what waits in each moderation queue, the factories with the most requests in 90 days, open tenders, this year's orders and this month's tokens. Each figure is read from the tables when the page opens, so the admin page costs about a dozen reads of ucode. "This month" and "this year" follow Tashkent time. A buyer has no summary and gets 403.
- **An article is written in up to three languages.** `article` holds a title, a lead and a text per language (English, Russian, Uzbek); any may be empty. A reader gets the language of their screen, or else the first one written, marked with a tag (`pickLang()` in `data/content.ts`). A language that is started must be finished before the article can be published. The text is plain: an empty line starts a paragraph and a line that starts with `## ` is a subheading (`blocksOf()`); nothing else is markup, so nothing a writer types can run as code.
- **Readers and likes are counted once per user.** The first time a manufacturer's or a buyer's user opens an article, `server/marks.ts` writes a `user_mark` row and `server/news.ts` adds one to the article's `views`; a like works the same way. Staff reading an article are not counted. The counts are kept on the article, and whatever changes them runs one at a time per article.
- **A draft does not exist for readers.** A draft or archived article, and a draft event, answer 404 to a manufacturer or a buyer and are in no list they get. A cancelled event stays in their calendar, marked, and takes no stand requests or guests.
- **A reader learns numbers about an event, never names.** `/api/exhibitions` gives a manufacturer or a buyer its own company's stand request or registration, how many stands are left and how many manufacturers hold one. Who they are is for staff only: a factory's name is not shown to a buyer who has not opened its passport, and an exhibitor list would show it.
- **Stands are given out by a B2Tex manager, one at a time.** A manufacturer asks for a stand on a published partner event that has not ended and still has stands; a manager confirms it (with a stand number) or declines it with a note. Everything that changes one event runs through one queue (`inOrder("exhibition:…")`), so the last stand cannot be confirmed twice. Nothing is paid in the portal: the price is agreed with the manager. A buyer's guest registration counts at once.
- **An event companies take part in cannot be hidden or deleted.** Unpublishing and deleting are refused while a stand request or a registration is active (`has_entries`): cancel the event instead.
- **Choosing a winner starts an order.** The award calls `orderForTender()` (`server/orders.ts`): one `trade_order` per tender, with one lot that holds the tender's product and quantity at the winning price, planned over the lead time the winner offered. If that step fails, the tender's page offers "Start order tracking" to the buyer, the winner and staff; starting twice gives the same order.
- **A lot passes 11 stages in order** (`STAGES` in `data/orders.ts`). On the stage it is at, the factory fills in the stage's fields (`STAGE_FIELDS`), attaches photos and documents and closes the stage. Closing is one write to the lot's row (`current_stage`): that row says which stages are closed, and a report counts as confirmed when its lot has moved past it (`levelOf()`). A report with nothing in it cannot be confirmed, and a closed stage is not reopened.
- **The buyer reads a report once the stage is closed.** Until then every answer to the buyer leaves out the report's fields, notes, files and trail (`toReport()`), so a screen has nothing to hide. The one exception is cutting: the buyer sees the lays the factory has confirmed, also while cutting goes on.
- **Three levels of confirmation.** 1: the factory closed the stage. 2: the buyer approved the report. 3: B2Tex staff marked it as checked on site. The buyer can instead say what does not match; the factory answers, and the buyer's approval settles it. A discrepancy does not stop production.
- **B2Tex steps into a discrepancy.** Every open discrepancy is listed for staff on Admin → Production track ("Needs B2Tex"), with the lots whose current stage is behind its plan, and the ones nobody at B2Tex has written on are the menu badge and a dashboard line. On the stage, staff write a note both sides read (it stays open) or settle it with a decision (`resolvedBy: "staff"`); settling does not raise the report's confirmation level. A discrepancy the buyer changes loses the note and waits for B2Tex again. Staff can also move the planned end of an open stage, with a reason, to record a date the sides agreed on.
- **The buyer rates a completed order, once.** 1 to 5 stars; from 3 down a comment is required. It is kept on the order's own row and cannot be changed. The factory and B2Tex read the rating and the comment; other buyers get only the factory's average and the number of rated orders (`buyerRating`, `ratedOrders` on `/api/factories`), never the comment or who gave it. A completed order counts as waiting for its buyer until it is rated.
- **The order is what was awarded.** A factory may split a lot at the contract stage (another colour or article tracked on its own) and name its article and colours, but the total quantity and the price stay. It may move the planned end of an open stage with a reason the buyer reads; the stages after it move by the same days.
- **Cutting is reported as lays.** A lay is entered, split into bundles (numbered through the lot, with the sewing master for each size) and confirmed. Cutting closes when every lay is confirmed. There are no separate cutting, bundling and checking roles: any user of the factory does all three, and each step records who did it.
- **Only B2Tex staff cancel an order**, with a reason both sides read. A cancelled order takes no more writes. Staff read every report, also unconfirmed ones, and change nothing else.
- **Files of an order** are stored encrypted like every upload and served only through `/api/orders/{code}/files/{id}`: a shared document (10 a side) to both sides and staff, a stage's file (12 a stage) to the buyer once the stage is closed.
- **The change history is stored as kinds, not sentences.** `order_event.kind` (stage_closed, plan_changed, lot_split, …) is worded by `modules/tracking/History.tsx`, so it reads in the user's language; only a person's own reason is kept as text.
- **Files of a tender** are stored encrypted like every upload and served only through `/api/tenders/{code}/files/{id}`: the buyer's files to everyone who may see the tender, a proposal's files to its factory, to staff, and to the buyer once the deadline has passed. Each side may attach 6, while the tender takes proposals.
- **A blocked buyer's tenders take no proposals** and are not offered to factories; a factory that already answered one still sees it.

To move a module to ucode:

1. Add its tables to `../ucode/schema.mjs` and run `node ucode/sync.mjs`.
2. Add route handlers under `app/api/` that check the session and call `ucode.list / create / update` from `server/ucode.ts`. Scope every query to the session's organisation.
3. Replace the module's seed import (`data/seed/*.json`) and store actions with calls to those handlers. Each such action already carries a `// ucode:` comment.
4. Chat and notifications poll for updates (ucode has no browser realtime).
