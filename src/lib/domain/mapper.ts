import type {
  ColumnMappingEntry,
  EntityKind,
  TargetProfileId,
} from "@/lib/storage/types";

export interface TargetFieldSpec {
  key: string;
  label: string;
  required: boolean;
  type: "string" | "email" | "phone" | "date" | "number" | "country";
  aliases: string[];
}

export interface TargetProfileSpec {
  id: TargetProfileId;
  name: string;
  vendor: string;
  description: string;
  fields: Record<EntityKind, TargetFieldSpec[]>;
}

const COMMON_ACCOUNT_FIELDS: TargetFieldSpec[] = [
  {
    key: "externalId",
    label: "Account External ID",
    required: true,
    type: "string",
    aliases: [
      "external_id",
      "externalid",
      "account_id",
      "accountid",
      "company_id",
      "companyid",
      "erp_id",
      "legacy_id",
      "id",
      "acct_code",
      "customer_code",
    ],
  },
  {
    key: "companyName",
    label: "Company Name",
    required: true,
    type: "string",
    aliases: [
      "company_name",
      "companyname",
      "company",
      "account_name",
      "accountname",
      "name",
      "org_name",
      "legal_name",
      "denumire",
    ],
  },
  {
    key: "vatId",
    label: "VAT / IDNO",
    required: false,
    type: "string",
    aliases: [
      "vat_id",
      "vatid",
      "vat",
      "idno",
      "cui",
      "tax_id",
      "taxid",
      "registration_number",
      "fiscal_code",
    ],
  },
  {
    key: "countryCode",
    label: "Country Code",
    required: true,
    type: "country",
    aliases: [
      "country_code",
      "countrycode",
      "country",
      "iso_country",
      "tara",
      "billing_country",
    ],
  },
  {
    key: "phone",
    label: "Main Phone",
    required: false,
    type: "phone",
    aliases: ["phone", "main_phone", "telephone", "tel", "company_phone", "telefon"],
  },
  {
    key: "domain",
    label: "Website Domain",
    required: false,
    type: "string",
    aliases: ["domain", "website", "web", "company_domain", "url"],
  },
  {
    key: "updatedAt",
    label: "Updated At",
    required: false,
    type: "date",
    aliases: ["updated_at", "updatedat", "modified_at", "last_modified", "updated"],
  },
];

const COMMON_CONTACT_FIELDS: TargetFieldSpec[] = [
  {
    key: "externalId",
    label: "Contact External ID",
    required: true,
    type: "string",
    aliases: [
      "external_id",
      "externalid",
      "contact_id",
      "contactid",
      "person_id",
      "legacy_id",
      "id",
    ],
  },
  {
    key: "accountExternalId",
    label: "Account External ID (FK)",
    required: true,
    type: "string",
    aliases: [
      "account_external_id",
      "accountexternalid",
      "account_id",
      "accountid",
      "company_id",
      "companyid",
      "parent_account_id",
      "erp_account_id",
    ],
  },
  {
    key: "fullName",
    label: "Full Name",
    required: true,
    type: "string",
    aliases: [
      "full_name",
      "fullname",
      "contact_name",
      "name",
      "nume_complet",
      "person_name",
    ],
  },
  {
    key: "email",
    label: "Email Address",
    required: true,
    type: "email",
    aliases: ["email", "email_address", "work_email", "mail", "e_mail"],
  },
  {
    key: "phone",
    label: "Mobile / Direct Phone",
    required: false,
    type: "phone",
    aliases: ["phone", "mobile", "mobile_phone", "direct_phone", "tel", "telefon"],
  },
  {
    key: "roleTitle",
    label: "Job Title",
    required: false,
    type: "string",
    aliases: ["role_title", "job_title", "title", "role", "position", "functie"],
  },
  {
    key: "countryCode",
    label: "Country Code",
    required: false,
    type: "country",
    aliases: ["country_code", "countrycode", "country", "iso_country"],
  },
  {
    key: "updatedAt",
    label: "Updated At",
    required: false,
    type: "date",
    aliases: ["updated_at", "updatedat", "modified_at", "last_modified", "updated"],
  },
];

const COMMON_DEAL_FIELDS: TargetFieldSpec[] = [
  {
    key: "externalId",
    label: "Deal External ID",
    required: true,
    type: "string",
    aliases: [
      "external_id",
      "externalid",
      "deal_id",
      "dealid",
      "opportunity_id",
      "invoice_id",
      "id",
    ],
  },
  {
    key: "accountExternalId",
    label: "Account External ID (FK)",
    required: true,
    type: "string",
    aliases: [
      "account_external_id",
      "accountexternalid",
      "account_id",
      "accountid",
      "company_id",
      "companyid",
      "customer_id",
    ],
  },
  {
    key: "dealName",
    label: "Deal Name",
    required: true,
    type: "string",
    aliases: ["deal_name", "dealname", "opportunity_name", "title", "name", "subject"],
  },
  {
    key: "amount",
    label: "Amount",
    required: true,
    type: "number",
    aliases: ["amount", "deal_value", "value", "total_amount", "arr", "sum"],
  },
  {
    key: "stage",
    label: "Pipeline Stage",
    required: true,
    type: "string",
    aliases: ["stage", "deal_stage", "pipeline_stage", "status"],
  },
  {
    key: "closeDate",
    label: "Close Date",
    required: false,
    type: "date",
    aliases: ["close_date", "closedate", "expected_close", "target_date", "due_date"],
  },
  {
    key: "updatedAt",
    label: "Updated At",
    required: false,
    type: "date",
    aliases: ["updated_at", "updatedat", "modified_at", "last_modified"],
  },
];

export const TARGET_PROFILES: Record<TargetProfileId, TargetProfileSpec> = {
  hubspot: {
    id: "hubspot",
    name: "HubSpot Standard",
    vendor: "HubSpot CRM",
    description:
      "Maps Companies, Contacts, and Deals using HubSpot object import conventions with strict association keys.",
    fields: {
      accounts: COMMON_ACCOUNT_FIELDS,
      contacts: COMMON_CONTACT_FIELDS,
      deals: COMMON_DEAL_FIELDS,
    },
  },
  salesforce: {
    id: "salesforce",
    name: "Salesforce Enterprise",
    vendor: "Salesforce Sales Cloud",
    description:
      "Maps Account, Contact, and Opportunity objects with External_ID__c upsert keys and ISO close dates.",
    fields: {
      accounts: COMMON_ACCOUNT_FIELDS,
      contacts: COMMON_CONTACT_FIELDS,
      deals: COMMON_DEAL_FIELDS,
    },
  },
  odoo: {
    id: "odoo",
    name: "Odoo ERP",
    vendor: "Odoo 17 / 18",
    description:
      "Maps res.partner companies, res.partner contacts, and crm.lead opportunities with European VAT normalization.",
    fields: {
      accounts: COMMON_ACCOUNT_FIELDS,
      contacts: COMMON_CONTACT_FIELDS,
      deals: COMMON_DEAL_FIELDS,
    },
  },
};

function normalizeHeaderToken(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function buildDeterministicMappings(
  headers: string[],
  entity: EntityKind,
  profileId: TargetProfileId
): ColumnMappingEntry[] {
  const specs = TARGET_PROFILES[profileId].fields[entity];
  const claimedTargets = new Set<string>();

  return headers.map((header) => {
    const normalized = normalizeHeaderToken(header);
    let matchedField: string | null = null;
    let confidence = 0;

    for (const spec of specs) {
      if (claimedTargets.has(spec.key)) continue;
      if (normalized === spec.key.toLowerCase() || spec.aliases.includes(normalized)) {
        matchedField = spec.key;
        confidence = normalized === spec.key.toLowerCase() ? 0.99 : 0.93;
        claimedTargets.add(spec.key);
        break;
      }
    }

    if (!matchedField) {
      for (const spec of specs) {
        if (claimedTargets.has(spec.key)) continue;
        if (
          spec.aliases.some(
            (alias) => normalized.includes(alias) || alias.includes(normalized)
          )
        ) {
          matchedField = spec.key;
          confidence = 0.78;
          claimedTargets.add(spec.key);
          break;
        }
      }
    }

    return {
      sourceHeader: header,
      targetField: matchedField,
      confidence,
      source: "deterministic",
    };
  });
}
