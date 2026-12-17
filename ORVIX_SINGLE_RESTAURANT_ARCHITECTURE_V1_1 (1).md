# Orvix Global — Single Restaurant Demo
## System Architecture and Implementation Specification
Version 1.1 | Status: Proposed, ready for implementation planning

## 1. Purpose and scope
Build a polished, responsive restaurant website with a functional reservation system and private administration dashboard. Optimize for mobile performance, minimal infrastructure complexity and a $0/month demonstration deployment within Cloudflare free allowances. Keep business logic reusable for a future Orvix Restaurant Engine, without implementing multi-tenancy now.

### MVP requirements
- Public homepage, menu, gallery, contact/location and reservation pages.
- Dynamic menu categories, dishes, prices, availability and images.
- Customers can check availability, submit a reservation and receive an immediate on-screen success dialog after the reservation is committed.
- Staff can view automatically confirmed bookings, cancel exceptional bookings, block/unblock selected dates and time ranges from a colour-coded calendar, manage dishes, upload images and configure tables.
- Prevent double bookings at the database level, including concurrent submissions.
- Secure all staff routes and APIs; protect public booking submissions from abuse.
- Use fictional customer data for demonstrations. No approval queue or pending reservations.

### Out of scope
Multi-tenancy, centralized Orvix portal, subscriptions, online ordering, payments, SMS, delivery, loyalty, microservices, WebSockets, Durable Objects, Redis, Docker and Kubernetes. Email and SMS confirmations are explicitly out of scope; do not collect email addresses or integrate messaging providers.

## 2. Technology stack
| Layer | Choice | Purpose |
|---|---|---|
| Web framework | Astro + TypeScript | Static and server-rendered pages; HTTP endpoints |
| Interactive UI | React | Reservation form and admin dashboard |
| Styling | Tailwind CSS | Responsive design; custom restaurant branding |
| Animation | CSS; GSAP selectively | Premium visual experience without excessive JS |
| Backend | Astro API routes | Thin HTTP adapters; no separate Hono deployment |
| Runtime | Cloudflare Workers | One application deployment with static assets |
| Database | Cloudflare D1 | SQLite-based relational data |
| Media | Cloudflare R2 | One bucket for restaurant images |
| Authentication | Cloudflare Access (subject to hostname support) | Staff identity and access policies |
| Bot protection | Cloudflare Turnstile | Validate booking submissions server-side |
| Client server-state | TanStack Query | Admin fetching, refresh and mutation handling |
| Validation | Zod | Request and configuration schemas |
| Source control | GitHub | Version control and CI |
| Testing | Vitest, Playwright, Wrangler local runtime | Unit, integration and browser tests |

Use mutually compatible stable package versions and commit the lockfile. Verify the current Astro Cloudflare adapter and Wrangler configuration against official documentation before scaffolding. Do not assume a specific adapter version or obsolete binding API.

## 3. Architecture
```mermaid
flowchart TD
    C[Customer browser] --> E[Cloudflare edge: HTTPS, CDN, routing]
    A[Staff browser] --> E
    E --> S[Static Astro assets]
    E --> W[Single Cloudflare Worker]
    W --> P[Astro SSR pages and API routes]
    P --> Auth[Staff authentication and authorization]
    P --> V[Validation and business services]
    Auth --> V
    V --> R[Repository interfaces and implementations]
    R --> D[(One D1 database)]
    R --> B[(One R2 media bucket)]
    P --> M[React admin and reservation components]
```
The diagram is logical: React executes in the browser after HTML/JS delivery, while SSR, API routes, authorization and data access execute in the Worker. Static assets can bypass Worker execution when routing is configured accordingly. Browsers never receive D1 or R2 credentials.

### Node responsibilities
- **Cloudflare edge:** routes HTTPS requests, serves static assets and cached public content, and provides network security controls.
- **Astro:** pre-renders stable pages at build time and renders dynamic pages on demand. React islands hydrate only where interactivity is necessary.
- **React:** interactive form, availability selection, booking calendar and list, menu editor and admin navigation. It calls same-origin APIs.
- **Worker:** executes server-side code on request; no dedicated server process to maintain. Database calls still incur latency.
- **API routes:** parse input, enforce authentication/authorization, call services and translate results to HTTP responses.
- **Services:** own business rules, validation, booking lifecycle and menu operations. They must not depend on Astro request objects.
- **Repositories:** encapsulate parameterized SQL, D1 bindings and R2 operations. Expose typed interfaces to services.
- **D1:** authoritative storage for tables, reservations, slot occupancy, menu and settings.
- **R2:** object storage for compressed images; D1 stores object keys and metadata, not image binaries.
- **Cloudflare Access:** preferred identity gate if supported for the deployed hostname; backend still verifies identity and permissions. Never assume the free workers.dev hostname supports the desired Access path policy. Test this before deployment; if unavailable, implement a secure server-side session with an appropriate identity provider or use a supported hostname. Never deploy an unprotected admin.

## 4. Repository structure
```text
restaurant-demo/
  public/                 # static fonts, brand images, icons
  src/
    components/
      website/
      admin/
      shared/
    layouts/
      WebsiteLayout.astro
      AdminLayout.astro
    pages/
      index.astro
      menu.astro
      reservations.astro
      gallery.astro
      contact.astro
      admin/              # protected, non-prerendered pages
      api/                # non-prerendered endpoints
    server/
      services/
      repositories/
      validation/
      auth/
      database/
    config/restaurant.ts
    types/
    styles/
    middleware.ts
  migrations/
  tests/
  astro.config.mjs
  wrangler.jsonc
  package.json
  tsconfig.json
  .dev.vars.example
  README.md
```
One repository, one application, one production Worker, one production D1 database and one production R2 bucket. Use local emulated resources during development; if remote staging is needed, provision separate staging resources rather than touching demo data.

## 5. Rendering and routes
| Route | Rendering and access |
|---|---|
| `/` | Static public homepage |
| `/menu` | SSR, short public cache; live dish data |
| `/reservations` | Static shell + hydrated React form |
| `/gallery`, `/contact` | Static public pages |
| `/admin`, `/admin/menu`, `/admin/reservations`, `/admin/tables`, `/admin/settings` | Protected dynamic pages; React admin components |
| `/api/*` | Dynamic Worker endpoints |
| `/media/*` | Public image delivery through validated R2 keys and caching |

Do not embed dynamic menu prices or availability in static pages unless a rebuild is acceptable. Use static brand assets for hero imagery. Keep private data out of prerendered HTML, public caches and client bundles.

## 6. Database design
Use migrations, foreign keys, parameterized statements and indexes. Store timestamps as UTC epoch seconds (integer) consistently; convert to restaurant-local time at boundaries using an IANA timezone such as Asia/Colombo. Money is integer minor units with an explicit currency. IDs can be UUID strings.

| Table | Fields / constraints |
|---|---|
| restaurant_settings | singleton id, name, timezone, currency, duration_minutes, slot_minutes, max_party_size, updated_at |
| blocked_slots | slot_start PRIMARY KEY (UTC epoch seconds), reason nullable, created_by, created_at; global restaurant-wide block |
| restaurant_tables | id, table_number UNIQUE, capacity CHECK > 0, is_active |
| menu_categories | id, name, display_order, is_active |
| menu_items | id, category_id FK, name, description, price_minor_units CHECK >= 0, image_key, is_available, display_order, updated_at |
| reservations | id, booking_reference UNIQUE, idempotency_key UNIQUE, request_hash, customer_name, phone, party_size, table_id FK (historical assignment), start_at, end_at, status, created_at, updated_at |
| reservation_slots | reservation_id FK, table_id FK, slot_start, PRIMARY KEY(table_id, slot_start) |
| staff_permissions | verified identity identifier, role, is_active (if application-level role mapping required) |
| audit_events | id, actor_id, action, entity_type, entity_id, created_at; no raw customer details |

Indexes: reservations(start_at,status), reservation_slots(reservation_id), menu_items(category_id,display_order). Validate party sizes, time ordering and allowed status values with SQL constraints where possible. Never physically delete tables that have historical bookings; deactivate them instead. Store historical table assignment separately if releasing occupied slots would otherwise remove it.

## 7. Reservation engine
### Availability and initial configurable assumptions
- All seven days and all configured time slots are open by default. No recurring weekly closures or manual approval workflow. Admin blocks individual slots, ranges or entire dates as exceptions.
- For this demo, assume a 24-hour local booking grid, 30-minute slot granularity, 90-minute seating duration, maximum party size 8 and one suitable table per booking. These are configurable defaults, not confirmed restaurant policies. No arbitrary advance-booking cutoff; use bounded date queries and pagination. Past start times are never bookable. Support reservations crossing midnight and block checks across date boundaries. Use the restaurant timezone (Asia/Colombo by default).
- A slot is bookable only if not blocked, not in the past, and a suitable table is free for the entire seating interval. The calendar must not imply unlimited capacity.

### Lifecycle and customer experience
New bookings are immediately CONFIRMED after a successful database commit. No PENDING, REJECTED or EXPIRED states, no accept/reject buttons, no approval notifications. Staff may optionally cancel an existing booking in exceptional cases, with a confirmation dialog; cancellation atomically releases occupied slots. COMPLETED and NO_SHOW are optional staff housekeeping states, not required for MVP.

Collect customer name, phone number, date, start time and party size. Do not require an account or email address. After a successful response display an accessible modal:

> Your table is booked! Please provide your name and phone number to our staff when you arrive. We look forward to welcoming you!

Show the selected local date/time, party size and optional booking reference in the modal. Include a Done button, keyboard focus management and mobile layout. No email/SMS provider, queues, delivery jobs or messaging credentials for customer confirmations; staff authentication may still use an identity provider. On failure show a clear error and refresh availability; never display success before commit. Disable duplicate submissions while processing and reuse the idempotency key after uncertain network failures.

### Booking and blocking consistency
1. Validate input, normalize local time to UTC, check future start, slot alignment, party size and Turnstile. Check every slot in the half-open interval [start_at, end_at).
2. Check idempotency key and canonical request hash; return original result for identical retries, 409 for different payloads.
3. Read suitable active tables with sufficient capacity and no overlapping occupied slots or global blocks. Prefer smallest suitable table. Reads are advisory.
4. Insert the CONFIRMED reservation and all occupied slots in one atomic D1 batch. Enforce UNIQUE(table_id, slot_start) and database triggers that abort insertion of occupied slots if a matching blocked_slots row exists. Validate active table/capacity within the write path. Ensure all inserts roll back on error.
5. Add a reciprocal BEFORE INSERT trigger on blocked_slots that aborts if any active occupancy row exists at that slot_start. Blocking a range uses one atomic batch; if any slot already has a reservation, reject the entire block with 409 and show conflicting bookings to authorized staff. Do not silently cancel existing reservations. Admin may cancel them separately if necessary, then retry blocking. Unblocking deletes only blocked_slots rows, never reservations. Audit staff mutations. Serialize both operations through the same authoritative D1 database; test simultaneous block and booking requests.
6. Retry a bounded number of alternative tables on uniqueness conflicts; return 409 if none remain or a global block prevents booking. On ambiguous network failure check idempotency before retrying.
7. Return committed confirmation and booking reference. Cancellation uses conditional state update and slot deletion in the same transaction; repeated cancellation is idempotent. Preserve historical table assignment.

Example: a 19:00–20:30 booking occupies 19:00, 19:30 and 20:00. Blocking 19:30 prevents any new reservation overlapping it, including one starting at 19:00. Existing bookings must be resolved explicitly before blocking their occupied slots.

### Admin calendar (required MVP)
- Responsive React month calendar with previous/next month, Today, date selection, reservation counts, guest counts and a colour legend. Clicking a day opens a detailed daily timeline with 30-minute slots, booked tables, remaining capacity and reservation list (name, phone, party size, time).
- Use occupancy-based colours, not arbitrary absolute booking counts: green for below 50% occupied, yellow for 50% to below 100%, red for fully occupied or no remaining bookable capacity. For month view, calculate occupied table-slot units divided by unblocked active table-slot capacity for that local date; separately show booking count and blocked-slot count. For a day with no remaining viable booking starts show red even if occupancy is below 100%. For individual slots use occupied active tables / active tables; blocked slots are red with an explicit Blocked label or hatch. Fully blocked days are red; partially blocked days retain occupancy colour with a separate blocked indicator. Past dates are neutral/read-only. No active tables means unavailable, not green. These thresholds are demo UI defaults; keep configurable. Colour alone must never communicate status: include text, counts and accessible labels.
- Admin selects one or multiple slots, a start/end range, or Block entire day; shows local date/time and optional internal reason, confirms action, then refreshes calendar and public availability. Provide equivalent unblock actions. Existing bookings are visible and protected as described above. No accept/reject UI.
- Fetch monthly summaries with one bounded aggregate query/request; fetch daily detail on selection. Poll visible admin views every 15 seconds and invalidate after mutations. Public availability is always fresh and checked again on submit. No WebSockets or additional infrastructure.

## 8. API contract
All endpoints use JSON except media upload/delivery. Return consistent errors, e.g. `{ "error": { "code": "SLOT_UNAVAILABLE", "message": "Please select another time", "requestId": "..." } }`. Use 400 malformed input, 401 unauthenticated, 403 forbidden, 404 missing, 409 conflict, 422 validation failure, 429 rate limit, 500 generic server error. Never expose stack traces or SQL errors.

| Method | Route | Access / responsibility |
|---|---|---|
| GET | /api/menu | Public, cached menu |
| GET | /api/availability?date=YYYY-MM-DD&partySize=4 | Public, fresh availability; no customer data |
| POST | /api/reservations | Public, validate bot token and booking input |
| GET | /api/admin/reservations | Staff, date/status filters and pagination |
| PATCH | /api/admin/reservations/:id | Staff, exceptional cancellation only |
| GET | /api/admin/calendar?month=YYYY-MM | Staff, daily aggregate counts, occupancy and blocked status |
| GET | /api/admin/calendar/day?date=YYYY-MM-DD | Staff, slot detail and reservations |
| POST | /api/admin/calendar/blocks | Manager, atomically block selected slots or date range |
| DELETE | /api/admin/calendar/blocks | Manager, unblock selected slots or date range; JSON body |
| GET/POST | /api/admin/menu/categories | Staff, list/create categories |
| PATCH/DELETE | /api/admin/menu/categories/:id | Manager, update/archive |
| GET/POST | /api/admin/menu/items | Staff, list/create dishes |
| PATCH/DELETE | /api/admin/menu/items/:id | Manager, update/archive |
| POST | /api/admin/media | Manager, validated multipart upload |
| GET/POST | /api/admin/tables | Staff read; manager write |
| PATCH | /api/admin/tables/:id | Manager, modify/deactivate |
| GET/PATCH | /api/admin/settings | Manager, booking and table settings |

### Create reservation example
```json
{
  "customerName": "Demo Guest",
  "phone": "+94000000000",
  "partySize": 4,
  "date": "2027-01-15",
  "time": "19:00",
  "turnstileToken": "token-from-widget"
}
```
Send an `Idempotency-Key` header generated once per booking attempt. Successful response (201, or 200 on identical replay):
```json
{
  "reference": "DEMO-7K4M2Q",
  "status": "CONFIRMED",
  "startAt": "2027-01-15T13:30:00Z",
  "endAt": "2027-01-15T15:00:00Z"
}
```
No public endpoint should reveal customer details by a guessable booking ID. Limit field lengths, pagination sizes and request body sizes. Use an unpredictable reference and do not treat it as an authentication credential.

### Calendar block contract
POST and DELETE accept a bounded list of aligned local slots or a local date plus start/end time (end exclusive); full-day selection expands to every slot on that local date. Example POST body: `{ "date": "2027-01-15", "startTime": "18:00", "endTime": "21:00", "reason": "Private event" }`. Use an explicit `fullDay: true` alternative for entire dates. Return affected slot count on success; on conflict return 409 with authorized conflict details. Validate ranges, role and timezone server-side. Monthly response contains date, reservationCount, guestCount, occupiedTableSlots, availableCapacity, blockedSlotCount, status; daily response contains slot start, occupancy, block status, remaining capacity and authorized booking details. Never expose names or phones through public availability endpoints.

## 9. Menu and media workflow
Admin selects an image and compresses it client-side to WebP where supported. Enforce upload limits (e.g. 2 MB, JPEG/PNG/WebP), verify file signatures, reject SVG/HTML and generate an unpredictable versioned object key. Upload through the authenticated Worker to R2. Store the object key with the dish in D1. Do not overwrite an existing cached image key. If a database write fails after upload, record/clean orphaned objects; do not assume D1 and R2 share a transaction. Delete old images only after checking references. Serve images via `/media/<key>` with safe content type, nosniff and long immutable caching for versioned keys. Prefer static assets for images that never change. Keep the bucket private if serving through the Worker; no public upload access.

## 10. Security and privacy
- Protect both `/admin` (including subpaths) and `/api/admin/*`; verify Access JWT signature, issuer, audience and expiry server-side when using Access. Never trust arbitrary identity headers. Default deny.
- Enforce roles (manager vs reservation staff) in backend services. Avoid exposing management credentials to the browser.
- For cookie sessions, use Secure, HttpOnly, SameSite cookies; enforce CSRF protection and validate Origin on mutations. Apply origin checks to authenticated mutations even with Access.
- Validate Turnstile tokens via Siteverify on the server; reject invalid/expired/replayed tokens. Keep secrets in Worker secrets; use test keys only locally.
- Rate-limit public booking and availability endpoints using supported platform controls or application-level mechanisms; verify free-tier availability. Do not use Worker memory as a global rate-limit store.
- Parameterize SQL, validate all inputs, escape output, configure security headers and a suitable CSP. Avoid logging personal details, tokens or secrets.
- Mark admin and availability responses `Cache-Control: no-store`. Use same-origin APIs; no broad CORS policy.
- Demo uses synthetic data and a visible demo notice. Define retention, consent, deletion and backup policies before accepting real bookings.
- Protect preview and alternate Worker hostnames as well as the intended domain. Fail closed when authentication is not configured.

## 11. Performance and reliability
- Pre-render public pages wherever possible; configure static asset routing so static hits do not invoke dynamic code unnecessarily.
- Cache public menu HTML/JSON with a short TTL (e.g. 60 seconds); after updates, invalidate where supported or accept/document bounded staleness. Do not cache authenticated responses.
- Hydrate only interactive islands. Lazy-load below-fold images, set dimensions, optimize responsive sizes, preload the hero image selectively, self-host WOFF2 fonts and respect reduced-motion preferences.
- Use indexed queries, bounded result sets, D1 batch calls and minimal payloads. Avoid N+1 queries.
- Poll admin reservations every 15 seconds only while the tab is visible/active, and refresh after mutations. No WebSockets for MVP.
- Avoid CPU-heavy image processing or password hashing in the free Worker; prefer managed identity and client-side compression.
- Return friendly errors and retry options; do not blindly retry non-idempotent mutations. Keep reservation writes authoritative and avoid stale replica reads for critical decisions.
- Record structured logs with request ID, operation, timing and status (without PII). Monitor errors, quotas and CPU time. Document backup/export and restore procedures; test restore on non-production resources.

### Target metrics (not guarantees)
Mobile Lighthouse performance >=95 for homepage; LCP <=1.5s under a defined test profile; cached TTFB <=100ms from intended geography; booking API p95 <=500ms under representative load. Measure actual deployed behavior, including cold requests and Sri Lankan network conditions. Zero latency is impossible; database distance and network quality matter. Do not sacrifice booking consistency for speed.

## 12. Cloudflare deployment and cost
Use a single free Workers account and the free `workers.dev` hostname for the demo. Proposed URL: `restaurant-demo.<account-subdomain>.workers.dev` (illustrative). One D1 binding `DB`, one R2 binding `MEDIA`, separate secrets for authentication and Turnstile. Wrangler configuration must follow the installed Astro adapter's generated entry point and asset directory; do not blindly overwrite generated configuration.

Planning assumptions from the previous architecture discussion (verify current official quotas before deployment):
| Service | Free allowance / planning assumption |
|---|---|
| Static assets | Free requests when served directly as static assets |
| Workers | 100,000 requests/day; 10 ms CPU/invocation |
| D1 | 5 million rows read/day; 100,000 rows written/day; 5 GB account storage (per-database limits also apply) |
| R2 Standard | 10 GB-month storage; 1M Class A and 10M Class B operations/month; no egress charge |
| Access | Free plan subject to eligibility, user and hostname restrictions |
| Domain | Free workers.dev hostname; custom domain registration not included |

Target infrastructure cost: $0/month, subject to actual limits and billing eligibility. R2 may require payment-method activation and can bill overages independently. If strictly no billing activation is acceptable, use bundled static images for the first demo and defer dynamic uploads (explicitly disclose that limitation). Free-tier exhaustion can interrupt requests. Do not activate paid products without approval. Upgrade to the paid Workers plan only when needed; it has separate usage limits and is not unlimited hosting.

### Setup workflow
```bash
npm create astro@latest restaurant-demo
cd restaurant-demo
npx astro add react
npx astro add cloudflare
npm install @tanstack/react-query zod
# Configure Tailwind using the current official Astro integration guide.
npx wrangler login
npx wrangler d1 create restaurant-demo-db
npx wrangler r2 bucket create restaurant-demo-media
# Populate generated Wrangler configuration with actual IDs and bindings.
npx wrangler d1 migrations apply restaurant-demo-db --local
npm run dev
npm run build
# Only after explicit approval for remote resources/deployment:
npx wrangler d1 migrations apply restaurant-demo-db --remote
npx wrangler deploy
```
Commands are illustrative; confirm current CLI syntax and adapter output. Store credentials in local ignored `.dev.vars` or Worker secrets. Commit only placeholders. Use GitHub CI for type checking, lint, tests and build; manual approval for deployment. Back up before destructive migrations.

Official references for implementation verification:
- https://docs.astro.build/en/guides/integrations-guide/cloudflare/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/cloudflare-one/access-controls/
- https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

## 13. Testing and acceptance criteria
Unit: default-open scheduling, local-to-UTC conversion, midnight crossing, party size, slot generation, calendar colours, idempotency hash and input validation.
Integration: real local D1 migrations, concurrent bookings competing for one table (exactly one succeeds), partial batch rollback, cancellation release, simultaneous block/booking race, atomic range blocking, unblock, conflict with existing bookings, idempotent retry, role enforcement, menu CRUD and R2 upload/error handling.
E2E: customer opens site, sees menu, checks availability, submits booking, receives reference; staff logs in, sees automatically confirmed booking; staff blocks a free range from calendar, customer cannot reserve an overlapping interval, staff unblocks range and availability returns; manager adds dish and it becomes visible within cache TTL. Test mobile layout, keyboard navigation, accessibility and unauthorized admin/API access.
Deployment smoke: public static/SSR routes, DB and R2 bindings, authentication on every reachable hostname, no leaked secrets, quotas, logs and response caching. Measure performance on deployed site. Seed only fictional data.

## 14. Implementation phases
0. Scaffold Astro + React + Cloudflare integration; verify static page, SSR endpoint, local D1/R2 bindings and build. Resolve authentication feasibility before remote deployment.
1. Create migrations, seed data, repository interfaces and pure business services; implement atomic reservation flow and tests.
2. Build public API and secure admin endpoints; implement identity checks, authorization, validation and Turnstile.
3. Build polished public website and React booking form; implement admin menu, media, tables, settings and reservation dashboard with monthly calendar, daily timeline and slot blocking.
4. Run integration/E2E tests, optimize images and caching, document setup and deployment; deploy only with approval and verify free-tier behavior.
5. Future: extract reusable services and admin components into packages, optionally introduce Hono, and provision independent Worker/D1/R2 resources for each paying restaurant. Do not implement this phase in MVP.

## 15. Instructions for Codex
Treat this document as the implementation specification. Inspect the repository first. Work incrementally starting with Phase 0, use strict TypeScript, keep API routes thin, use dependency injection for repositories, and avoid speculative abstractions. Do not introduce Hono, multi-tenancy or separate deployments for this demo. Validate framework compatibility from official documentation. Run type checks, tests and builds after each phase. Maintain a README with commands, architecture decisions and known limitations. Never hard-code production secrets, disable authentication to make a demo work, or substitute mocked booking logic for atomic persistence. Do not provision paid resources, deploy remotely or apply remote migrations without explicit owner approval. Report files changed, tests run, failures, assumptions and next steps at each milestone.

### Definition of done
A single responsive restaurant application runs locally and can deploy to one Cloudflare Worker with one D1 database and one R2 bucket; the core customer and staff workflows function end-to-end, bookings are automatically confirmed and race-safe, success is shown only on screen, calendar blocking and occupancy colours work, staff routes are protected, menu updates are reflected within the documented TTL, and measured usage/performance and free-tier limitations are documented. Actual deployment, costs and performance remain unverified until implementation and testing.
