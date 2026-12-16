# cutoverpilot

CRM and ERP business data migration dry-run validator, quarantine and repair transformer, and Go/No-Go cutover manifest generator.

## Why this exists

B2B CRM and ERP cutovers frequently break after import due to unverified legacy CSV exports. Common failures include contact rows referencing missing company accounts, duplicate company records split across subtle VAT/IDNO formatting differences (`MD-100293` vs `100293`), unvalidated local phone numbers, double-encoded Windows-1250 mojibake (`ÅŸ/Å£` instead of `ș/ț`), and silent month/day date swaps.

`cutoverpilot` stages `Accounts`, `Contacts`, and `Deals` CSV exports in a 6-pass dry-run pipeline before anything touches production. Engineers map legacy columns to target CRM schemas (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`), inspect `Before -> After` repair diffs, quarantine orphaned foreign keys or ambiguous dates, enforce a `98%` readiness gate with dual Solutions Lead and Client Sponsor sign-off, and export clean import-ready CSVs alongside a SHA-256 dataset manifest and A4 cutover/rollback runbook.

## Ecosystem positioning (0% overlap)

A review of existing repositories in this workspace confirms zero overlap with `cutoverpilot`:

| Project | Domain and Scope | Difference from `cutoverpilot` |
|---|---|---|
| `schemadoctor` | Streaming JSON repair reverse proxy for LLM outputs | Operates on live token streams, not multi-entity CRM CSV migrations |
| `branchdb` | Ephemeral PostgreSQL database branching for dev/test | Manages SQL database snapshots, not business entity record hygiene |
| `schemaguard` | Static SQL DDL migration analyzer (SARIF) | Lints SQL table definitions, not operational `Accounts`/`Contacts`/`Deals` CSVs |
| `tablerip` | Financial table extraction from PDFs and HTML | Extracts tables from unstructured documents rather than validating CRM cutovers |
| `brief2scope` | Agency project brief WBS and margin scoping | Estimates project budgets, not data migration readiness |
| `reconcileai` | Three-way AP invoice, PO, and receipt matching | Reconciles accounting documents rather than CRM entity cutovers |
| `syncloom` | Sub-20ms Postgres logical replication (`pgoutput`) | Streams runtime DB changes rather than pre-cutover CSV quarantine and sign-off |
| `gridpipe` | OpenXML XLSX processing engine | Manipulates spreadsheet binaries rather than cross-entity FK and Go/No-Go gating |
| `uploadgate` | Low-memory resumable binary upload gateway | Handles chunked file transport rather than domain-specific record repair |
| `releasecraft` | Semantic Git release manager | Automates repository changelogs rather than operational CRM cutovers |

## Core capabilities

1. **5-Stage Live Pipeline Command Center (`/`)**: Live pipeline stepper (`Upload -> Map -> 6-Pass Dry-Run -> Quarantine Diff -> Go/No-Go`), real-time readiness ring (`98%` default gate), inline UTF-8 mojibake and E.164 phone diff ticker, Autopilot vs. Human Responsibility Matrix, and persistent audit outbox.
2. **Schema Mapper and 6-Pass Quarantine Workbench (`/dry-run`)**: RFC-4180 multi-file CSV parser (UTF-8 BOM handling, delimiter auto-detection, 5 MB and 2,500-row limits), dual AI + deterministic alias column mapper, and interactive `Before -> After` repair review and manual quarantine resolution.
3. **Go/No-Go Gate and A4 Runbook (`/runbook`)**: Pre-flight verification checklist, dual Solutions Engineer + Client Sponsor sign-off, SHA-256 export digest manifest, anti-SSRF webhook dispatch (`#migration-war-room`), and printable A4 cutover/rollback runbook.
4. **Target CRM Schemas and Exports (`/schemas`)**: Switch target profiles (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`), tune readiness thresholds and strict FK rules, and export clean import CSVs and neutralized quarantine CSVs.

## Tech stack

- **Frontend and API:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Validation and Security:** Zod schema validation, OWASP CSV formula-injection neutralization, anti-SSRF DNS/IP webhook checks, per-IP Supabase rate limiting
- **Persistence:** Isolated `cutoverpilot_*` tables in Supabase Postgres with RLS server-secret verification and automatic `localStorage` fallback
- **Testing:** Vitest unit suite covering RFC-4180 parsing, all 6 audit passes, mojibake/E.164 repairs, date ambiguity detection, and readiness math

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Run tests, type checks, lint, and production build:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Documentation

- [Architecture overview](docs/ARCHITECTURE.md)
- [6-pass audit specification](docs/AUDIT_PASSES.md)
- [Supabase schema and RLS](docs/supabase_schema.sql)
- [Master implementation plan](MASTER_PLAN.md)

## License

MIT License. See [LICENSE](LICENSE).
