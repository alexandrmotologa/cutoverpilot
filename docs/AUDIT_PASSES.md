# 6-Pass Dry-Run Audit Specification

Every staged migration run executes six sequential deterministic passes:

1. **Pass 1: Required Fields and Types**
   - Validates mapped mandatory fields per target CRM profile (`HubSpot Standard`, `Salesforce Enterprise`, `Odoo ERP`).
   - Checks email syntax on `Contacts.email` and parses numeric `Deals.amount` values including both US (`48,500.50`) and European (`48.500,50`) decimal notation.
   - Quarantine codes: `QUARANTINE_MISSING_REQUIRED`, `QUARANTINE_INVALID_TYPE`.

2. **Pass 2: Cross-Entity Foreign Key Integrity**
   - Indexes normalized `Accounts.externalId` values.
   - Verifies every `Contact.accountExternalId` and `Deal.accountExternalId` resolves to a staged account.
   - Unmatched keys route to `QUARANTINE_ORPHAN_FK`, block `GO_READY` when `strictFkMode` is enabled, or remain non-blocking advisory flags when `strictFkMode` is disabled.

3. **Pass 3: Duplicate Natural Keys**
   - Normalizes `externalId`, `email` (trimmed lowercase), and `vatId` / `IDNO` (uppercase alphanumeric with leading country prefixes such as `MD-` or `RO-` stripped for canonical matching).
   - Compares `updatedAt` timestamps so the newest record remains clean while older collisions are flagged as `DUPLICATE_ENTITY` for exclusion.

4. **Pass 4: Date-Format Ambiguity Detector**
   - Scans every non-empty date cell in a mapped date column before converting.
   - Distinguishes ISO `YYYY-MM-DD`, unambiguous `DD/MM/YYYY` (`day > 12`), unambiguous `MM/DD/YYYY` (`month > 12`), invalid calendar dates, and ambiguous `<=12 / <=12` entries.
   - Routes ambiguous columns to `AMBIGUOUS_DATE_LOCALE` unless an unambiguous column majority or explicit user locale policy (`EU_DMY` or `US_MDY`) resolves them.

5. **Pass 5: UTF-8 Mojibake and E.164 Phone Repairer**
   - Replaces common double-encoded Windows-1250/ISO-8859-2 byte sequences (`Ã¢`, `Ã®`, `Äƒ`, `ÅŸ`, `Å£`, `Åž`, `Å¢`, `Ã¼`, `Ã¶`, `Ã¤`) with canonical UTF-8 characters and normalizes whitespace.
   - Strips `tel:` prefixes and extensions, resolves entity `countryCode` (inheriting parent `Account.countryCode` on `Contacts` when absent), formats numbers into strict E.164 (`+373...`, `+40...`, `+49...`), and quarantines unparseable values as `INVALID_PHONE_E164`.
   - Reverts explicitly `REJECTED` repair diffs back to original values in clean exports while blocking `GO_READY` until the affected cell is fixed or re-approved.

6. **Pass 6: Migration Readiness Index and Go/No-Go Gate**
   - Computes `ReadinessPct = 100 * (CleanRows + ApprovedRepairedRows) / max(1, TotalRows)`.
   - Locks the cutover gate as `NO_GO_BLOCKED` whenever `ReadinessPct < goThresholdPct`, `OrphanFKCount > 0` under strict FK mode, or pending/rejected repairs or blocking quarantine issues remain.
   - Sealing the SHA-256 dataset manifest additionally requires verified backup/rollback checkboxes and dual Solutions Engineer + Client Sponsor sign-off.
