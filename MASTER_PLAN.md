# cutoverpilot: Architecture, Engineering, and Deployment Master Plan

> CRM and ERP business data migration dry-run validator, quarantine/repair transformer, and Go/No-Go cutover manifest generator.
> Target positioning: Applied AI Engineer, Solutions Engineering and RevOps Automation Architect, Full-Stack Data Engineer.
> Ecosystem focus: Pre-cutover operational CSV/CRM/ERP record hygiene, foreign-key integrity, E.164/VAT/diacritics repair, and Go-Live readiness gating.

## 1. Executive Summary and Strategic Positioning

### 1.1 Real-World Business Problem
When B2B teams migrate customer, contact, and deal data from legacy spreadsheets or aging ERPs into modern CRMs or ERPs (HubSpot, Salesforce, Odoo, NetSuite), live cutovers fail for predictable reasons:
1. Orphaned foreign keys and silent duplicates: Contact or deal exports reference accounts missing from the master company sheet, or duplicate company records split across subtle VAT/IDNO spacing differences (`MD-100293` vs `100293`).
2. Corrupted formatting and locale encoding: Unvalidated phone strings, Windows-1250 mojibake breaking Romanian and European diacritics (`ș/ț`), and mixed `DD/MM/YYYY` vs. `MM/DD/YYYY` date rows corrupt reporting once imported live.
3. Irreversible live imports without dry-run gates: Implementation engineers lack a dry-run quarantine board, deterministic rollback pack, and dual customer/engineer Go/No-Go sign-off before switching production traffic.

### 1.2 Ecosystem Positioning (0% Overlap)
Comparison against companion public repositories confirms zero functional overlap with `cutoverpilot`:
- [schemadoctor](https://github.com/alexandrmotologa/schemadoctor): Streaming JSON self-healing reverse proxy and incremental AST repair engine for LLMs and local SLMs.
- [branchdb](https://github.com/alexandrmotologa/branchdb): Ephemeral Postgres database branching and snapshot tooling for developer environments.
- [schemaguard](https://github.com/alexandrmotologa/schemaguard): Static SQL DDL migration analyzer emitting SARIF diagnostics.
- [tablerip](https://github.com/alexandrmotologa/tablerip): Go financial table extraction and arithmetic reconciliation engine for PDF and HTML documents.
- [brief2scope](https://github.com/alexandrmotologa/brief2scope): Agency project brief to role WBS, gross margin guard, and Statement of Work estimator.
- [reconcileai](https://github.com/alexandrmotologa/reconcileai): Three-way accounts payable document matching between invoices, purchase orders, and receipts.
- [syncloom](https://github.com/alexandrmotologa/syncloom): Sub-20ms PostgreSQL logical replication (`pgoutput`) CDC propagation engine.
- [gridpipe](https://github.com/alexandrmotologa/gridpipe): Native OpenXML XLSX spreadsheet processing engine.
- [uploadgate](https://github.com/alexandrmotologa/uploadgate): Low-memory resumable binary file upload gateway.
- [releasecraft](https://github.com/alexandrmotologa/releasecraft): Semantic Git release manager and changelog generator.
- `cutoverpilot` (this project): Automates operational business-entity CSV migrations (`Accounts`, `Contacts`, `Open Deals`). It infers target CRM schema mappings using dual AI and deterministic header matching, runs a 6-pass dry-run audit (required fields, orphan FK detection, normalized VAT/email deduplication, column-wide date-locale ambiguity detection, mojibake and E.164 phone repairs, readiness scoring), quarantines defective rows for review, enforces explicit Solutions Lead and Client Sponsor Go/No-Go sign-off, and outputs clean import CSVs, quarantine CSVs, a SHA-256 dataset manifest, and an A4 cutover/rollback runbook.

### 1.3 Portfolio, GitHub and Social Positioning
- GitHub metadata coupling (13 topics across 4 dimensions):
  - Primary Domain: `data-migration`, `revops-automation`, `crm-cutover`, `data-quality`
  - Protocols / Formats: `csv-validation`, `json-schema`, `sha256-manifest`
  - Engineering Patterns: `dry-run-validation`, `deterministic-transforms`, `human-in-the-loop`
  - Stack / Category: `nextjs`, `typescript`, `supabase`
- 90-second demo workflow: Stage messy `Accounts.csv`, `Contacts.csv`, and `Deals.csv` legacy ERP exports, let `cutoverpilot` map headers to `HubSpot Standard`, quarantine 3 orphan contacts and ambiguous dates, repair Romanian mojibake (`ÅŸ/Å£` to `ș/ț`) and local phones into E.164 with inline `Before -> After` diffs, unlock the `98%` Go/No-Go gate by approving repairs and resolving blockers, and download clean import CSVs alongside the SHA-256 manifest and A4 Cutover Runbook.

## 2. System Architecture

```text
+-----------------------------------------------------------------------+
|         Legacy Export Intake (Accounts CSV + Contacts/Deals CSV)      |
|   RFC-4180 Multi-File CSV Upload (<= 5 MB, <= 2,500 rows per entity)  |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|      Dual AI Schema Mapper & Deterministic 6-Pass Dry-Run Auditor     |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Column Mapping Engine       |---->| Referential & Key Auditor   |  |
|  | - Gemini/OpenAI/Anthropic   |     | - Orphan FK check           |  |
|  |   + deterministic alias match |     | - Normalized VAT/email dupes|  |
|  +-----------------------------+     | - Ambiguous MM/DD vs DD/MM  |  |
|                                      +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |     Deterministic Repair Engine & Quarantine Readiness Score    |  |
|  |  - Mojibake UTF-8 fix, E.164 phones, ISO-8601 dates, trim/case  |  |
|  |  - Clean Row % vs Threshold Gate -> GO_READY / NO_GO_BLOCKED    |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Go/No-Go Sign-Off & Export |
|  - Isolated cutoverpilot_*    |         |  - Approve Auto-Repairs     |
|    tables with RLS enabled    |         |  - Clean Import CSV + SHA   |
|  - Rate Limits & Audit Log    |         |  - A4 Cutover/Rollback Plan |
+-------------------------------+         +-----------------------------+
```

## 3. Mathematical, Algorithmic, and Edge-Case Rules

### 3.1 RFC-4180 Parser and Intake Edge Cases
- Strips UTF-8 BOM (`\uFEFF`) and normalizes `\r\n` / `\r` line endings.
- Auto-detects delimiter across `,`, `;`, and `\t` by inspecting header consistency outside double-quoted spans.
- Supports quoted multiline fields and escaped `""` double quotes.
- Rejects payloads exceeding `5 MB` or `2,500` rows per entity, empty files without data rows, and files with zero headers.
- Deduplicates identical header names deterministically (e.g. `Phone`, `Phone (2)`) and normalizes ragged rows by padding missing trailing cells or flagging extra overflow columns.

### 3.2 Deterministic 6-Pass Dry-Run Audit
1. **Pass 1: Required Fields and Schema Types:**
   - Checks target CRM profile mandatory fields (`Accounts`: `externalId`, `companyName`, `countryCode`; `Contacts`: `externalId`, `accountExternalId`, `email`, `fullName` or `firstName`/`lastName`; `Deals`: `externalId`, `accountExternalId`, `dealName`, `amount`).
   - Missing mandatory values or non-numeric deal amounts route to `QUARANTINE_MISSING_REQUIRED` or `QUARANTINE_INVALID_TYPE`.
2. **Pass 2: Cross-Entity Foreign Key Integrity:**
   - Builds normalized key set from valid `Accounts.externalId` values (trimmed, case-folded lookup).
   - Verifies every `Contact.accountExternalId` and `Deal.accountExternalId` resolves to an existing staged account; unmatched non-empty IDs route to `QUARANTINE_ORPHAN_FK`.
3. **Pass 3: Duplicate Natural Keys:**
   - Normalizes emails (`lowercased`, trimmed), VAT/IDNO codes (alphanumeric uppercase with leading country prefixes such as `MD-` or `RO-` stripped for canonical comparison), and normalized company names.
   - Detects collisions (`DUPLICATE_ENTITY`), marking the secondary/older `updatedAt` row for human merge or drop while preserving deterministic newest-wins tie-breaking.
4. **Pass 4: Date-Format Ambiguity Detector:**
   - Scans the entire date column before converting any cell to ISO-8601 `YYYY-MM-DD`.
   - Tracks counts of unambiguous `DD/MM/YYYY` (`part1 > 12`), unambiguous `MM/DD/YYYY` (`part2 > 12`), ISO `YYYY-MM-DD`, invalid calendar dates (such as `2025-02-30`), and ambiguous `<=12 / <=12` dates.
   - When ambiguous rows exist without an unambiguous column majority or explicit user locale setting (`EU_DMY` vs `US_MDY`), flags `AMBIGUOUS_DATE_LOCALE` rather than silently swapping day and month.
5. **Pass 5: UTF-8 Mojibake and E.164 Phone Repairer:**
   - Applies reversible repair rules for common Windows-1250/ISO-8859-2 double-encoded sequences (`Ã¢` -> `â`, `Ã®` -> `î`, `Äƒ` -> `ă`, `ÅŸ` -> `ș`, `Å£` -> `ț`, `Åž` -> `Ș`, `Å¢` -> `Ț`, `Ã¼` -> `ü`, `Ã¶` -> `ö`, `Ã¤` -> `ä`, `â€™` -> `'`, etc.) and trims extra internal/trailing whitespace.
   - Resolves entity `countryCode` (inheriting from parent `Account` on `Contacts` when missing) to format local phone numbers (`069 123 456`, `0040 722 415 890`, `(030) 901820`) into strict E.164 (`+37369123456`, `+40722415890`, `+4930901820`). Validates `8` to `15` E.164 digits; unparseable phone strings route to `INVALID_PHONE_E164`.
   - Every repair stores `{ field, before, after, rule, status: "PENDING" | "APPROVED" | "REJECTED" }`.
6. **Pass 6: Migration Readiness Index and Go/No-Go Gate:**
   - $$\text{ReadinessPct} = 100 \cdot \frac{\text{CleanRows} + \text{ApprovedRepairedRows}}{\max(1, \text{TotalRows})}$$
   - Cutover status locks as `NO_GO_BLOCKED` whenever `(strictFkMode && OrphanFKCount > 0)` or `UnresolvedQuarantineCount > 0` or `ReadinessPct < goThresholdPct` (default `98%`).
   - Transitions to `GO_READY` once threshold and blocker checks pass, unlocking dual sign-off and cutover manifest sealing.

### 3.3 Security and Validation Guardrails
- CSV uploads capped at `5 MB` and `2,500` rows per file.
- Formula-injection neutralization (`'` prefix on cells starting with `=`, `@`, `\t`, `\r`, or formula-like `+`/`-` expressions) applied deterministically on exported quarantine CSVs, with strict OWASP mode toggleable for clean CRM import CSVs where E.164 `+` prefixes may be consumed by downstream CRM parsers.
- Per-IP rate limiting via Supabase (`cutoverpilot_rate_limits`: 5 AI schema-mapping calls per 2 minutes, 25/day per hashed IP, 120/day global cap) with instant deterministic header-alias mapper fallback.
- Anti-SSRF guard on outbound `#migration-war-room` webhook notifications (HTTPS only, blocks loopback, private IPv4/IPv6 ranges, link-local metadata endpoints, and DNS lookups resolving to private IPs).

## 4. Core Workflows, Human Gates, and UI Routes

1. `/` (**Cutover Command Center**):
   - Opens directly with the 5-Stage Live Pipeline Stepper (`Upload -> Map -> 6-Pass Dry-Run -> Quarantine Diff -> Go/No-Go`), live 98% Readiness Ring, and inline UTF-8/E.164 repair diff ticker.
   - Displays live KPI counters (`Total Records Staged`, `Readiness Score`, `Quarantined / Orphaned Rows`, `Cutover Gate Status`), Autopilot vs. Human Responsibility Matrix, and Audit Trail & Outbox.
2. `/dry-run` (**CSV Schema Mapper, 6-Pass Auditor, and Quarantine Workbench**):
   - Clean multi-file CSV upload (`Accounts`, `Contacts`, `Deals`), one-click Legacy ERP Sample loader, and workspace reset.
   - Interactive column-mapping editor with AI/Deterministic mapping trigger + `ActionLoader` and status notices.
   - Filterable row-level Quarantine & Auto-Repair Diff Table showing `Before -> After` transformations, single/batch repair approval, and manual cell correction for quarantined rows.
3. `/runbook` (**Go/No-Go Gate, Cutover Timeline, and Rollback Pack**):
   - Pre-flight checklist (`Backup Snapshot Verified`, `Orphan FKs Resolved`, `Readiness >= 98%`), dual sign-off (`Solutions Engineer` + `Client Sponsor`), SHA-256 cleaned dataset manifest, webhook dispatch, and A4 Printable Cutover & Rollback Runbook (`.txt` / `.md` / Print A4).
4. `/schemas` (**Target CRM Schemas, Validation Rules, and Exports**):
   - Target CRM profiles (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`), configurable readiness threshold, strict FK toggle, date-locale preference, and clean/quarantine CSV exports.

## 5. UX, Visual Design Identity, Accessibility, and Persistence

- **Design Genre and Palette:** Dark-Slate Engineering Pipeline Console built natively on Deep Charcoal (`#0F172A` / `#1E293B`) with Telemetry Teal (`#14B8A6`), Quarantine Amber (`#F59E0B`), and Orphan-FK Rose (`#F43F5E`).
- **Typography Pairing:** `Inter` UI typography paired with `JetBrains Mono` (`tabular-nums`) for entity IDs, E.164 phone diffs, UTF-8 repair previews, and SHA-256 digests.
- **UI Standards:** English-only RevOps/Engineering UI, `tabular-nums` on counts/gauges, `white-space: nowrap; flex-shrink: 0` on all buttons, tabs, and badges.
- **Responsive and WCAG 2.1 AA:** Verified across `320px` to `1920px` with zero horizontal overflow, visible focus indicators, and Escape/backdrop modal close.
- **Supabase Persistence:** Isolated `cutoverpilot_*` tables in Supabase Postgres with RLS secret gate and `localStorage` fallback.

## 6. Directory Structure

```text
cutoverpilot/
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Cutover Command Center
│   │   ├── dry-run/page.tsx                 # Schema Mapper, 6-Pass Auditor & Diff Repairs
│   │   ├── runbook/page.tsx                 # Go/No-Go Gate, Timeline & Rollback Runbook
│   │   ├── schemas/page.tsx                 # Target Schemas, Rules & Clean/Quarantine CSVs
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           └── map-schema/route.ts      # AI/deterministic column mapping & repair hints
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, DiffCell, AuditOutbox
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts
│       ├── domain/                          # auditor.ts, repairs.ts, mapper.ts, manifest.ts, csv.ts
│       ├── data/seed.ts                     # Realistic legacy ERP Accounts, Contacts & Deals with defects
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── AUDIT_PASSES.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/                                   # Vitest suite for parser, 6 passes, security & readiness
├── .env.example
├── LICENSE
├── package.json
├── README.md
└── MASTER_PLAN.md
```

## 7. Implementation and Verification Roadmap

1. **Phase 1: 6-Pass Dry-Run Auditor, FK & Repair Engine (`src/lib/domain/`, `tests/`)**
   - Build RFC-4180 parser, orphan FK checks, VAT/email deduplication, column date-ambiguity detection, mojibake/E.164 repairs, CSV export neutralization, SHA-256 manifest, and Vitest coverage.
2. **Phase 2: Schema Mapping API, Rate Limits & Persistence (`src/lib/ai/`, `src/lib/storage/`, `src/app/api/`)**
   - Implement `/api/ai/map-schema` with Zod validation and deterministic alias fallback, anti-SSRF webhooks, and isolated `cutoverpilot_*` Supabase tables.
3. **Phase 3: UI Quarantine Diff, Go/No-Go Gate & Runbook (`src/app/`, `src/components/`)**
   - Build all 4 routes with `ActionLoader`, toast notices, live Before/After diff badges, clean + quarantine CSV exports, and A4 Cutover/Rollback Runbook.
4. **Phase 4: Audit, Accessibility, and Deployment**
   - Pass `vitest run`, `tsc --noEmit`, `eslint .`, `next build`, responsive viewport audit, `accesslumens` (`0` Critical/Serious), and live Vercel deploy.
