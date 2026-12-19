<p align="center">
  <img src="docs/images/logo.png?raw=true" alt="CutoverPilot Logo" width="130" style="border-radius: 24px;" />
</p>

<h1 align="center">CutoverPilot</h1>

<p align="center">
  CRM and ERP business data migration dry-run validator, quarantine and repair transformer, and Go/No-Go cutover manifest generator.
</p>

<p align="center">
  <a href="https://cutoverpilot-khaki.vercel.app">Live Demo</a> &bull;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/AUDIT_PASSES.md">6-Pass Audit Spec</a> &bull;
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-0F172A?style=flat-square&logo=nextdotjs" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-14B8A6?style=flat-square&logo=supabase&logoColor=white" alt="Supabase Postgres" />
  <img src="https://img.shields.io/badge/Vitest-12%20Passing-10B981?style=flat-square" alt="Vitest 12 Passing" />
</p>

<p align="center">
  <img src="docs/images/cutoverpilot_demo.gif" alt="CutoverPilot live pipeline walkthrough" width="900" />
</p>

## Why this exists

B2B CRM and ERP cutovers frequently fail after import due to unverified legacy CSV exports. Common failures include contact rows referencing missing company accounts, duplicate company records split across subtle VAT/IDNO formatting differences (`MD-100293` vs `100293`), unvalidated local phone numbers, double-encoded Windows-1250 mojibake (`ÅŸ/Å£` instead of `ș/ț`), and silent month/day date swaps.

`cutoverpilot` stages `Accounts`, `Contacts`, and `Deals` CSV exports in a 6-pass dry-run pipeline before anything touches production. Engineers map legacy columns to target CRM schemas (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`), inspect `Before -> After` repair diffs, resolve quarantined foreign keys or ambiguous dates, enforce a `98%` readiness gate with dual Solutions Engineer and Client Sponsor sign-off, and export clean import-ready CSVs alongside a SHA-256 dataset manifest and A4 cutover/rollback runbook.

## Ecosystem positioning (0% overlap)

Comparison against companion public repositories confirms zero functional overlap with `cutoverpilot`:

| Project | Domain and Scope | Difference from `cutoverpilot` |
|---|---|---|
| [schemadoctor](https://github.com/alexandrmotologa/schemadoctor) | Streaming JSON repair reverse proxy for LLM outputs | Operates on live token streams, not multi-entity CRM CSV migrations |
| [branchdb](https://github.com/alexandrmotologa/branchdb) | Ephemeral PostgreSQL database branching for dev/test | Manages SQL database snapshots, not business entity record hygiene |
| [schemaguard](https://github.com/alexandrmotologa/schemaguard) | Static SQL DDL migration analyzer (SARIF) | Lints SQL table definitions, not operational `Accounts`/`Contacts`/`Deals` CSVs |
| [tablerip](https://github.com/alexandrmotologa/tablerip) | Financial table extraction from PDFs and HTML | Extracts tables from unstructured documents rather than validating CRM cutovers |
| [brief2scope](https://github.com/alexandrmotologa/brief2scope) | Agency project brief WBS and margin scoping | Estimates project budgets, not data migration readiness |
| [reconcileai](https://github.com/alexandrmotologa/reconcileai) | Three-way AP invoice, PO, and receipt matching | Reconciles accounting documents rather than CRM entity cutovers |
| [syncloom](https://github.com/alexandrmotologa/syncloom) | Sub-20ms Postgres logical replication (`pgoutput`) | Streams runtime DB changes rather than pre-cutover CSV quarantine and sign-off |
| [gridpipe](https://github.com/alexandrmotologa/gridpipe) | OpenXML XLSX processing engine | Manipulates spreadsheet binaries rather than cross-entity FK and Go/No-Go gating |
| [uploadgate](https://github.com/alexandrmotologa/uploadgate) | Low-memory resumable binary upload gateway | Handles chunked file transport rather than domain-specific record repair |
| [releasecraft](https://github.com/alexandrmotologa/releasecraft) | Semantic Git release manager | Automates repository changelogs rather than operational CRM cutovers |

## Core capabilities

1. **5-Stage Live Pipeline Command Center (`/`)**: Live pipeline stepper (`Upload -> Map -> 6-Pass Dry-Run -> Quarantine Diff -> Go/No-Go`), real-time readiness ring (`98%` default gate), inline UTF-8 mojibake and E.164 phone diff ticker, Autopilot vs. Human Responsibility Matrix, and persistent audit outbox.
2. **Schema Mapper and 6-Pass Quarantine Workbench (`/dry-run`)**: RFC-4180 multi-file CSV parser (UTF-8 BOM handling, delimiter auto-detection, 5 MB and 2,500-row limits), dual AI (Gemini, OpenAI, Anthropic) plus deterministic alias column mapper, 6-pass status strip, one-click `Assign Account` FK remediation, and `Before -> After` repair approvals with rollback on rejection.
3. **Go/No-Go Gate and A4 Runbook (`/runbook`)**: Pre-flight verification checklist, dual Solutions Engineer + Client Sponsor sign-off gating SHA-256 export manifest sealing, anti-SSRF webhook dispatch (`#migration-war-room`), and printable A4 cutover/rollback runbook.
4. **Target CRM Schemas and Exports (`/schemas`)**: Switch target profiles (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`), tune readiness thresholds, strict FK rules, and date locale policies, and export clean import CSVs alongside OWASP-neutralized quarantine CSVs.

## Screenshots

| Command Center (Desktop) | Dry-Run & Quarantine Workbench |
|---|---|
| ![Command Center](docs/images/command_center_desktop.png) | ![Dry-Run Workbench](docs/images/dry_run_workbench.png) |

| Go/No-Go Gate & A4 Runbook | Mobile Command Center (375px) |
|---|---|
| ![Go/No-Go Runbook](docs/images/runbook_gate.png) | ![Mobile Responsive](docs/images/mobile_responsive.png) |

## Tech stack

- **Frontend and API:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Validation and Security:** Zod schema validation, OWASP CSV formula-injection neutralization, anti-SSRF DNS/IP/no-redirect webhook checks, per-IP Supabase rate limiting
- **Persistence:** Isolated `cutoverpilot_*` tables in Supabase Postgres with RLS server-secret verification and automatic `localStorage` fallback
- **Testing:** Vitest unit suite covering RFC-4180 parsing, all 6 audit passes, mojibake/E.164 repairs, European decimals, duplicate newest-wins tie-breaking, and readiness math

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
