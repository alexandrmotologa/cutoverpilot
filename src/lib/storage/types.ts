import { z } from "zod";

export const WorkspaceIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{3,64}$/, "Workspace ID must be 3 to 64 alphanumeric, underscore, or hyphen characters.");

export const EntityKindSchema = z.enum(["accounts", "contacts", "deals"]);
export type EntityKind = z.infer<typeof EntityKindSchema>;

export const TargetProfileIdSchema = z.enum(["hubspot", "salesforce", "odoo"]);
export type TargetProfileId = z.infer<typeof TargetProfileIdSchema>;

export const DateLocalePreferenceSchema = z.enum(["AUTO", "EU_DMY", "US_MDY"]);
export type DateLocalePreference = z.infer<typeof DateLocalePreferenceSchema>;

export const RepairStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED"]);
export type RepairStatus = z.infer<typeof RepairStatusSchema>;

export const QuarantineCodeSchema = z.enum([
  "QUARANTINE_MISSING_REQUIRED",
  "QUARANTINE_INVALID_TYPE",
  "QUARANTINE_ORPHAN_FK",
  "DUPLICATE_ENTITY",
  "AMBIGUOUS_DATE_LOCALE",
  "INVALID_PHONE_E164",
]);
export type QuarantineCode = z.infer<typeof QuarantineCodeSchema>;

export const GateStatusSchema = z.enum(["GO_READY", "NO_GO_BLOCKED"]);
export type GateStatus = z.infer<typeof GateStatusSchema>;

export const PipelineStageSchema = z.enum([
  "UPLOAD",
  "MAP",
  "DRY_RUN",
  "QUARANTINE",
  "GO_NO_GO",
]);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export const RepairDiffSchema = z.object({
  id: z.string(),
  entity: EntityKindSchema,
  rowIndex: z.number().int().nonnegative(),
  externalId: z.string(),
  field: z.string(),
  rule: z.enum(["MOJIBAKE_UTF8", "E164_PHONE", "ISO_DATE", "WHITESPACE_TRIM"]),
  before: z.string(),
  after: z.string(),
  status: RepairStatusSchema,
});
export type RepairDiff = z.infer<typeof RepairDiffSchema>;

export const QuarantineIssueSchema = z.object({
  id: z.string(),
  entity: EntityKindSchema,
  rowIndex: z.number().int().nonnegative(),
  externalId: z.string(),
  code: QuarantineCodeSchema,
  field: z.string(),
  value: z.string(),
  message: z.string(),
  blocking: z.boolean(),
  resolved: z.boolean(),
  resolutionNote: z.string().default(""),
});
export type QuarantineIssue = z.infer<typeof QuarantineIssueSchema>;

export const AuditedRowSchema = z.object({
  rowIndex: z.number().int().nonnegative(),
  externalId: z.string(),
  raw: z.record(z.string(), z.string()),
  mapped: z.record(z.string(), z.string()),
  repaired: z.record(z.string(), z.string()),
  status: z.enum(["CLEAN", "REPAIRED", "QUARANTINED"]),
  issueCodes: z.array(QuarantineCodeSchema),
  repairIds: z.array(z.string()),
});
export type AuditedRow = z.infer<typeof AuditedRowSchema>;

export const ColumnMappingEntrySchema = z.object({
  sourceHeader: z.string(),
  targetField: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  source: z.enum(["deterministic", "llm", "manual"]),
});
export type ColumnMappingEntry = z.infer<typeof ColumnMappingEntrySchema>;

export const StagedDatasetSchema = z.object({
  entity: EntityKindSchema,
  fileName: z.string(),
  delimiter: z.enum([",", ";", "\t"]),
  byteSize: z.number().int().nonnegative(),
  headers: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.string())),
  mappings: z.array(ColumnMappingEntrySchema),
});
export type StagedDataset = z.infer<typeof StagedDatasetSchema>;

export const EntityAuditReportSchema = z.object({
  entity: EntityKindSchema,
  totalRows: z.number().int().nonnegative(),
  cleanRows: z.number().int().nonnegative(),
  repairedRows: z.number().int().nonnegative(),
  approvedRepairedRows: z.number().int().nonnegative(),
  quarantinedRows: z.number().int().nonnegative(),
  orphanFkCount: z.number().int().nonnegative(),
  duplicateCount: z.number().int().nonnegative(),
  ambiguousDateCount: z.number().int().nonnegative(),
  auditedRows: z.array(AuditedRowSchema),
});
export type EntityAuditReport = z.infer<typeof EntityAuditReportSchema>;

export const AuditSummarySchema = z.object({
  totalRows: z.number().int().nonnegative(),
  cleanRows: z.number().int().nonnegative(),
  repairedRows: z.number().int().nonnegative(),
  approvedRepairedRows: z.number().int().nonnegative(),
  pendingRepairsCount: z.number().int().nonnegative(),
  rejectedRepairsCount: z.number().int().nonnegative(),
  quarantinedRows: z.number().int().nonnegative(),
  unresolvedQuarantineCount: z.number().int().nonnegative(),
  orphanFkCount: z.number().int().nonnegative(),
  duplicateCount: z.number().int().nonnegative(),
  ambiguousDateCount: z.number().int().nonnegative(),
  readinessPct: z.number().min(0).max(100),
  gateStatus: GateStatusSchema,
  gateBlockReasons: z.array(z.string()),
  entityReports: z.object({
    accounts: EntityAuditReportSchema,
    contacts: EntityAuditReportSchema,
    deals: EntityAuditReportSchema,
  }),
  repairs: z.array(RepairDiffSchema),
  issues: z.array(QuarantineIssueSchema),
});
export type AuditSummary = z.infer<typeof AuditSummarySchema>;

export const CutoverPolicySchema = z.object({
  goThresholdPct: z.number().min(80).max(100),
  strictFkMode: z.boolean(),
  dateLocale: DateLocalePreferenceSchema,
  strictFormulaNeutralization: z.boolean(),
  defaultCountryCode: z.string().min(2).max(2),
});
export type CutoverPolicy = z.infer<typeof CutoverPolicySchema>;

export const GoNoGoSignOffSchema = z.object({
  backupSnapshotVerified: z.boolean(),
  orphanFksReviewed: z.boolean(),
  rollbackWindowConfirmed: z.boolean(),
  solutionsEngineerName: z.string(),
  solutionsEngineerSignedAt: z.string().nullable(),
  clientSponsorName: z.string(),
  clientSponsorSignedAt: z.string().nullable(),
  cutoverWindowUtc: z.string(),
});
export type GoNoGoSignOff = z.infer<typeof GoNoGoSignOffSchema>;

export const MigrationRunSchema = z.object({
  id: z.string(),
  runName: z.string(),
  targetProfile: TargetProfileIdSchema,
  mappingSource: z.enum(["deterministic", "llm", "hybrid"]),
  mappingProvider: z.string(),
  stage: PipelineStageSchema,
  datasets: z.object({
    accounts: StagedDatasetSchema,
    contacts: StagedDatasetSchema,
    deals: StagedDatasetSchema,
  }),
  audit: AuditSummarySchema,
  manifestSha256: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MigrationRun = z.infer<typeof MigrationRunSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string(),
  actor: z.string(),
  action: z.string(),
  targetId: z.string(),
  summary: z.string(),
  createdAt: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const OutboxItemSchema = z.object({
  id: z.string(),
  channel: z.enum(["SLACK_WEBHOOK", "EMAIL_DIGEST"]),
  recipient: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: z.enum(["QUEUED", "SENT", "FAILED"]),
  createdAt: z.string(),
});
export type OutboxItem = z.infer<typeof OutboxItemSchema>;

export const WorkspaceMetricsSchema = z.object({
  runsExecuted: z.number().int().nonnegative(),
  rowsAudited: z.number().int().nonnegative(),
  repairsApproved: z.number().int().nonnegative(),
  cutoversSealed: z.number().int().nonnegative(),
});
export type WorkspaceMetrics = z.infer<typeof WorkspaceMetricsSchema>;

export const WorkspaceStateSchema = z.object({
  workspaceId: WorkspaceIdSchema,
  version: z.number().int().positive(),
  activeTargetProfile: TargetProfileIdSchema,
  policy: CutoverPolicySchema,
  activeRun: MigrationRunSchema,
  signOff: GoNoGoSignOffSchema,
  auditLog: z.array(AuditLogEntrySchema),
  outbox: z.array(OutboxItemSchema),
  metrics: WorkspaceMetricsSchema,
});
export type WorkspaceState = z.infer<typeof WorkspaceStateSchema>;
