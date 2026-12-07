process.env.SKIP_SCHEMA_GUARD_ON_BOOT = 'true';

import fs from 'fs';
import path from 'path';
import { buildApp } from '../app';

/**
 * Menghasilkan file OpenAPI spec (`openapi.json`) dari route & Zod schema Fastify
 * untuk dikonsumsi oleh `openapi-typescript` di front-end (tanpa perlu koneksi DB).
 */
async function main() {
  const app = buildApp({ skipDb: true });
  await app.ready();
  const spec = app.swagger();
  const outPath = path.resolve(process.cwd(), 'openapi.json');
  fs.writeFileSync(outPath, JSON.stringify(spec, null, 2), 'utf-8');
  console.log(`✅ OpenAPI spec emitted to ${outPath}`);
  await app.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Failed to emit OpenAPI spec:', err);
  process.exit(1);
});
