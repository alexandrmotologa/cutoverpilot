# 6-Pass Dry-Run Audit Specification

Every staged migration run executes six sequential deterministic passes:

1. **Pass 1: Required Fields and Types**
   - Validates mapped mandatory fields per target CRM profile (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`).
   - Checks numeric validity on `Deals.amount` and basic email syntax on `Contacts.email`.
   - Quarantine codes: `QUARANTINE_MISSING_REQUIRED`, `QUARANTINE_INVALID_TYPE`.

2. **Pass 2: Cross-Entity Foreign Key Integrity**
   - Indexes normalized `Accounts.externalId` values.
   - Verifies every `Contact.accountExternalId` and `Deal.accountExternalId` resolves to a staged account.
   - Unmatched keys route to `QUARANTINE_ORPHAN_FK` and block `GO_READY` when `strictFkMode` is enabled.

3. **Pass 3: Duplicate Natural Keys**
   - Normalizes `email` (trimmed lowercase) and `vatId` / `IDNO` (uppercase alphanumeric with optional country prefix stripped for collision matching).
   - Flags collisions as `DUPLICATE_ENTITY`, retaining deterministic newest-`updatedAt` metadata for merge or exclusion review.

4. **Pass 4: Date-Format Ambiguity Detector**
   - Scans every non-empty date cell in a mapped date column before converting.
   - Distinguishes ISO `YYYY-MM-DD`, unambiguous `DD/MM/YYYY` (`day > 12`), unambiguous `MM/DD/YYYY` (`month > 12`), invalid calendar dates, and ambiguous `<=12 / <=12` entries.
   - Routes ambiguous columns to `AMBIGUOUS_DATE_LOCALE` unless an unambiguous column majority or explicit user locale policy (`EU_DMY` or `US_MDY`) resolves them.

5. **Pass 5: UTF-8 Mojibake and E.164 Phone Repairer**
   - Replaces common double-encoded Windows-1250/ISO-8859-2 byte sequences (`Ã¢`, `Ã®`, `Äƒ`, `ÅŸ`, `Å£`, `Åž`, `Å¢`, `Ã¼`, `Ã¶`, `Ã¤`) with canonical UTF-8 characters and normalizes whitespace.
   - Normalizes phone strings against the entity's `countryCode` (inheriting parent `Account.countryCode` on `Contacts` when absent) into strict E.164 format (`+373...`, `+40...`, `+49...`) and quarantines unparseable values as `INVALID_PHONE_E164`.

6. **Pass 6: Migration Readiness Index and Go/No-Go Gate**
   - Computes `ReadinessPct = 100 * (CleanRows + ApprovedRepairedRows) / max(1, TotalRows)`.
   - Locks the cutover gate as `NO_GO_BLOCKED` whenever `ReadinessPct < goThresholdPct`, `OrphanFKCount > 0` under strict FK mode, or unresolved blocking quarantine rows remain.
