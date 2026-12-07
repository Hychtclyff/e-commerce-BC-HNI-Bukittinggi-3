import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

interface ContractColumn {
  codecId?: string;
  nativeType?: string;
  nullable?: boolean;
  default?: {
    kind: string;
    value?: unknown;
    expression?: string;
  };
}

interface ContractJson {
  storage?: {
    namespaces?: Record<
      string,
      {
        entries?: {
          table?: Record<
            string,
            {
              columns?: Record<string, ContractColumn>;
            }
          >;
        };
      }
    >;
  };
}

export interface SchemaAuditResult {
  checkedTables: number;
  checkedColumns: number;
  missingTables: string[];
  missingColumns: Array<{
    schema: string;
    table: string;
    column: string;
    nativeType: string;
    nullable: boolean;
  }>;
}

export async function auditContractSchema(client: Client): Promise<SchemaAuditResult> {
  const contractPath = path.resolve(process.cwd(), 'src/prisma/contract.json');
  const raw = fs.readFileSync(contractPath, 'utf-8');
  const contract = JSON.parse(raw) as ContractJson;
  const namespaces = contract.storage?.namespaces || {};

  const dbColsRes = await client.query<{
    table_schema: string;
    table_name: string;
    column_name: string;
  }>(
    `SELECT table_schema, table_name, column_name
     FROM information_schema.columns
     WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`
  );

  const existingTables = new Set<string>();
  const existingColumns = new Set<string>();
  for (const row of dbColsRes.rows) {
    existingTables.add(`${row.table_schema}.${row.table_name}`);
    existingColumns.add(`${row.table_schema}.${row.table_name}.${row.column_name}`);
  }

  const missingTables: string[] = [];
  const missingColumns: SchemaAuditResult['missingColumns'] = [];
  let checkedTables = 0;
  let checkedColumns = 0;

  for (const [schemaName, ns] of Object.entries(namespaces)) {
    const tables = ns.entries?.table || {};
    for (const [tableName, tableDef] of Object.entries(tables)) {
      checkedTables += 1;
      const fullTable = `${schemaName}.${tableName}`;
      if (!existingTables.has(fullTable)) {
        missingTables.push(fullTable);
        continue;
      }

      const columns = tableDef.columns || {};
      for (const [colName, colDef] of Object.entries(columns)) {
        checkedColumns += 1;
        if (!existingColumns.has(`${fullTable}.${colName}`)) {
          missingColumns.push({
            schema: schemaName,
            table: tableName,
            column: colName,
            nativeType: colDef.nativeType || 'text',
            nullable: colDef.nullable ?? true,
          });
        }
      }
    }
  }

  return {
    checkedTables,
    checkedColumns,
    missingTables,
    missingColumns,
  };
}

async function main() {
  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('❌ DIRECT_URL or DATABASE_URL is not set.');
    process.exit(1);
  }

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const result = await auditContractSchema(client);
    console.log(
      `[schema-audit] Checked ${result.checkedTables} tables and ${result.checkedColumns} columns.`
    );

    if (result.missingTables.length > 0) {
      console.error('❌ Missing tables:');
      for (const t of result.missingTables) {
        console.error(`  - ${t}`);
      }
    }

    if (result.missingColumns.length > 0) {
      console.error('❌ Missing columns:');
      for (const c of result.missingColumns) {
        console.error(
          `  - ${c.schema}.${c.table}."${c.column}" (${c.nativeType}, nullable=${c.nullable})`
        );
      }
    }

    if (result.missingTables.length > 0 || result.missingColumns.length > 0) {
      process.exitCode = 1;
      return;
    }

    console.log('✅ All contract tables and columns exist in the database.');
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('❌ schema-audit failed:', err);
    process.exit(1);
  });
}
