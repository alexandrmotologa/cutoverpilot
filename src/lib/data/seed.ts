import { runSixPassAudit } from "@/lib/domain/auditor";
import { parseCsvText } from "@/lib/domain/csv";
import { buildDeterministicMappings } from "@/lib/domain/mapper";
import type {
  CutoverPolicy,
  MigrationRun,
  StagedDataset,
  WorkspaceState,
} from "@/lib/storage/types";

export const DEFAULT_POLICY: CutoverPolicy = {
  goThresholdPct: 98,
  strictFkMode: true,
  dateLocale: "AUTO",
  strictFormulaNeutralization: false,
  defaultCountryCode: "MD",
};

export const SEED_ACCOUNTS_CSV = `erp_id,company_name,idno_vat,country_code,main_phone,website,updated_at
ACC-101,AgroTech ChiÅŸinÄƒu SRL,MD-100293,MD,069 123 456,agrotech.md,2026-11-10
ACC-102,DunÄƒrea Logistics SA,RO-448120,RO,0722-415-890,dunarealogistics.ro,2026-11-14
ACC-103,Carpathian Solar GmbH,DE29844102,DE,0049 30 901820,carpathiansolar.de,2026-11-12
ACC-104,Codru Wine Exports SRL,MD-204511,MD,068 441 902,codruwine.md,2026-11-15
ACC-105,Prut Grain Trading SA,MD-310982,MD,+373 22 504 110,prutgrain.md,2026-11-09
ACC-106,Transilvania MedTech SRL,RO-512890,RO,0744 812 300,transilvaniamed.ro,2026-11-18
ACC-107,Balkan Freight Systems,BG-881204,BG,088 712 4401,balkanfreight.bg,2026-11-05
ACC-108,Nistru Packaging S.A.,MD-118204,MD,060 998 214,nistrupack.md,2026-11-16
ACC-109,Vistula Cold Chain Sp.,PL-772109,PL,0501 224 890,vistulacold.pl,2026-11-11
ACC-110,Danube BioEnergy SRL,RO-630119,RO,0755 301 920,danubebio.ro,2026-11-17
ACC-111,Moldova Cloud Ops SRL,MD-990412,MD,079 512 880,moldovacloud.md,2026-11-19
ACC-112,AgroTech Chișinău Legacy,100293,MD,+37369123456,agrotech.md,2026-10-01`;

export const SEED_CONTACTS_CSV = `contact_id,account_id,full_name,email,mobile,job_title,updated_at
CNT-201,ACC-101,Ion ÅžtefÄƒnescu,ion.stefanescu@agrotech.md,069 214 550,Operations Director,2026-11-10
CNT-202,ACC-101,Maria CÄƒlugÄƒru,maria@agrotech.md,068 331 910,Finance Lead,2026-11-11
CNT-203,ACC-102,Radu Popescu-Å¢urcanu,radu.popescu@dunarealogistics.ro,0723 811 402,VP Supply Chain,2026-11-14
CNT-204,ACC-102,Elena Dumitrescu,elena@dunarealogistics.ro,0724 550 118,Fleet Manager,2026-11-14
CNT-205,ACC-103,Lukas Weber,l.weber@carpathiansolar.de,030 4419280,Head of Procurement,2026-11-12
CNT-206,ACC-103,Hannah Richter,h.richter@carpathiansolar.de,+49304419285,Project Controller,2026-11-13
CNT-207,ACC-104,Victor BÄƒlan,victor@codruwine.md,069 770 123,Export Manager,2026-11-15
CNT-208,ACC-105,Ana Moraru,ana.moraru@prutgrain.md,069 881 204,Commodity Trader,2026-11-09
CNT-209,ACC-106,Andrei Munteanu,andrei@transilvaniamed.ro,0745 102 394,CTO,2026-11-18
CNT-210,ACC-107,Georgi Ivanov,g.ivanov@balkanfreight.bg,+359887124499,Dispatch Lead,2026-11-05
CNT-211,ACC-108,Sergiu Rusu,sergiu@nistrupack.md,060 223 145,Plant Director,2026-11-16
CNT-212,ACC-109,Marek Kowalski,m.kowalski@vistulacold.pl,+48501224891,Cold Chain Ops,2026-11-11
CNT-213,ACC-110,Ioana Vasilescu,ioana@danubebio.ro,0756 912 340,Regulatory Affairs,2026-11-17
CNT-214,ACC-111,Alexandru Cebotari,alex@moldovacloud.md,079 401 220,Platform Architect,2026-11-19
CNT-215,ACC-991,Orphan Lead One,orphan1@unmatched-erp.md,069 111 222,Legacy Buyer,2026-11-02
CNT-216,ACC-994,Orphan Lead Two,orphan2@unmatched-erp.ro,0721 333 444,Legacy Buyer,2026-11-03
CNT-217,ACC-999,Orphan Lead Three,orphan3@unmatched-erp.de,030 9988771,Legacy Buyer,2026-11-04`;

export const SEED_DEALS_CSV = `deal_id,account_id,deal_name,amount,stage,close_date,updated_at
DL-301,ACC-101,2026 Grain Telemetry Rollout,48500,Negotiation,04/05/2026,2026-11-10
DL-302,ACC-102,Fleet GPS Cutover Phase 2,62000,Proposal Sent,2026-12-15,2026-11-14
DL-303,ACC-103,Inverter Grid Monitoring Annual,94000,Commit,2026-12-20,2026-11-12
DL-304,ACC-104,EU Export Compliance Portal,28000,Discovery,2026-12-28,2026-11-15
DL-305,ACC-106,Clinic ERP Sync License,54000,Contract Review,2026-12-18,2026-11-18
DL-306,ACC-108,Automated Pallet Labeling,31500,Qualified,2026-12-22,2026-11-16
DL-307,ACC-110,Biogas Plant Metering Suite,71000,Negotiation,2026-12-30,2026-11-17
DL-308,ACC-111,Multi-Region Backup Cutover,39000,Commit,2026-12-19,2026-11-19`;

function stageSeedCsv(
  entity: "accounts" | "contacts" | "deals",
  fileName: string,
  csvText: string
): StagedDataset {
  const parsed = parseCsvText(csvText);
  return {
    entity,
    fileName,
    delimiter: parsed.delimiter,
    byteSize: parsed.byteSize,
    headers: parsed.headers,
    rows: parsed.rows,
    mappings: buildDeterministicMappings(parsed.headers, entity, "hubspot"),
  };
}

export function createSeedWorkspaceState(workspaceId = "ws_cutover_demo"): WorkspaceState {
  const now = "2026-12-16T18:00:00.000Z";
  const datasets = {
    accounts: stageSeedCsv("accounts", "legacy_erp_accounts.csv", SEED_ACCOUNTS_CSV),
    contacts: stageSeedCsv("contacts", "legacy_erp_contacts.csv", SEED_CONTACTS_CSV),
    deals: stageSeedCsv("deals", "legacy_erp_deals.csv", SEED_DEALS_CSV),
  };

  const audit = runSixPassAudit({
    datasets,
    targetProfile: "hubspot",
    policy: DEFAULT_POLICY,
  });

  const activeRun: MigrationRun = {
    id: "run_erp_hubspot_q4",
    runName: "Legacy ERP to HubSpot Q4 Cutover",
    targetProfile: "hubspot",
    mappingSource: "deterministic",
    mappingProvider: "deterministic-alias-v1",
    stage: "QUARANTINE",
    datasets,
    audit,
    manifestSha256: "",
    createdAt: now,
    updatedAt: now,
  };

  return {
    workspaceId,
    version: 1,
    activeTargetProfile: "hubspot",
    policy: DEFAULT_POLICY,
    activeRun,
    signOff: {
      backupSnapshotVerified: true,
      orphanFksReviewed: false,
      rollbackWindowConfirmed: true,
      solutionsEngineerName: "Alexandr Motologa",
      solutionsEngineerSignedAt: null,
      clientSponsorName: "Elena Rusu (VP RevOps)",
      clientSponsorSignedAt: null,
      cutoverWindowUtc: "2026-12-19 02:00 UTC",
    },
    auditLog: [
      {
        id: "log_seed_1",
        actor: "CutoverPilot Auditor",
        action: "SIX_PASS_DRY_RUN",
        targetId: activeRun.id,
        summary: `Audited ${audit.totalRows} staged rows: ${audit.repairedRows} repairs staged, ${audit.orphanFkCount} orphan FKs quarantined.`,
        createdAt: now,
      },
    ],
    outbox: [
      {
        id: "out_seed_1",
        channel: "SLACK_WEBHOOK",
        recipient: "#migration-war-room",
        payload: {
          runId: activeRun.id,
          gateStatus: audit.gateStatus,
          readinessPct: audit.readinessPct,
          orphanFkCount: audit.orphanFkCount,
        },
        status: "QUEUED",
        createdAt: now,
      },
    ],
    metrics: {
      runsExecuted: 1,
      rowsAudited: audit.totalRows,
      repairsApproved: 0,
      cutoversSealed: 0,
    },
  };
}
