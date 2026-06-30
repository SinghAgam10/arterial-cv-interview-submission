export type AppEnv = {
  databaseUrl: string;
  pgFeatureservUrl: string;
  pgTileservUrl: string;
  port: number;
};

function readEnv(name: string, fallback: string): string {
  const value = Bun.env[name];
  return value === undefined || value.trim() === '' ? fallback : value;
}

function readPort(): number {
  const raw = readEnv('PORT', '3000');
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT: ${raw}`);
  }
  return parsed;
}

export const env: AppEnv = {
  databaseUrl: readEnv(
    'DATABASE_URL',
    'postgres://arterial:arterial@localhost:54329/arterial_interview',
  ),
  pgFeatureservUrl: readEnv('PG_FEATURESERV_URL', 'http://localhost:9000'),
  pgTileservUrl: readEnv('PG_TILESERV_URL', 'http://localhost:7800'),
  port: readPort(),
};

