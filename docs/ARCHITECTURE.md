# Architecture Overview

`cutoverpilot` runs a deterministic dry-run validation pipeline between legacy ERP/spreadsheet CSV exports and modern CRM/ERP targets.

## Layers

1. **Intake and Parsing (`src/lib/domain/csv.ts`)**:
   - Enforces file size (`<= 5 MB`) and row caps (`<= 2,500` rows per entity).
   - Strips UTF-8 BOM, normalizes line endings, auto-detects delimiters (`,`, `;`, `\t`), and parses quoted RFC-4180 cells.
2. **Schema Mapping (`src/lib/domain/mapper.ts`, `src/lib/ai/`)**:
   - `/api/ai/map-schema` validates payloads with Zod, enforces per-IP Supabase rate limits, and queries Gemini, OpenAI, or Anthropic when a server key is configured.
   - Falls back deterministically to curated CRM/ERP header alias tables whenever AI keys are absent, rate-limited, or disabled.
3. **6-Pass Auditor and Repair Engine (`src/lib/domain/auditor.ts`, `src/lib/domain/repairs.ts`)**:
   - Evaluates required fields, cross-entity foreign keys (`Contacts` and `Deals` against `Accounts`), normalized natural-key duplicates (`email`, `vatId`, `companyName`), column-wide date locale ambiguity, and deterministic UTF-8 mojibake and E.164 phone repairs.
   - Computes the weighted `ReadinessPct` and enforces the `GO_READY` / `NO_GO_BLOCKED` cutover gate.
4. **Manifest, Security, and Persistence (`src/lib/domain/manifest.ts`, `src/lib/utils/security.ts`, `src/lib/storage/`)**:
   - Generates SHA-256 dataset digests for clean import CSVs and builds printable A4 cutover/rollback runbooks.
   - Stores workspace state, audit trail, outbox events, and rate-limit buckets in isolated `cutoverpilot_*` tables in Supabase Postgres via `x-cutoverpilot-server-secret` RLS verification, with transparent `localStorage` fallback when unconfigured.
