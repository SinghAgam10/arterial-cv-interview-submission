import postgres from 'postgres';
import { sql as drizzleSql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';

import { env } from '../env';
import * as schema from './schema';

export const postgresClient = postgres(env.databaseUrl, {
  max: 8,
});

export const db = drizzle(postgresClient, { schema });

export type DbClient = typeof db;

export async function checkDatabaseReadiness(): Promise<{
  ok: boolean;
  postgisVersion?: string;
}> {
  const rows = (await db.execute(
    drizzleSql`SELECT PostGIS_Version() AS postgis_version`,
  )) as Array<{ postgis_version: string }>;
  return {
    ok: true,
    postgisVersion: rows[0]?.postgis_version,
  };
}

export async function runInTransaction<T>(
  callback: (transaction: DbClient) => Promise<T>,
): Promise<T> {
  return db.transaction((transaction) =>
    callback(transaction as unknown as DbClient),
  );
}

export async function closeDatabase(): Promise<void> {
  await postgresClient.end({ timeout: 5 });
}
