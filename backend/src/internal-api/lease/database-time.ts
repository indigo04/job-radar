import type { Prisma } from '../../generated/prisma/client.js';

/** Minimal raw-query capability required to read the PostgreSQL clock. */
type DatabaseTimeClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One millisecond-precision timestamp returned by the database. */
interface DatabaseTimeRow {
  now: Date;
}

/**
 * Read wall-clock time inside the transaction and reject missing, duplicate or
 * invalid rows.
 */
export async function readDatabaseTime(
  client: DatabaseTimeClient,
): Promise<Date> {
  const rows = await client.$queryRaw<DatabaseTimeRow[]>`
    SELECT
      date_trunc(
        'milliseconds',
        clock_timestamp()
      ) AS "now"
  `;

  const now = rows[0]?.now;

  if (
    rows.length !== 1 ||
    !(now instanceof Date) ||
    !Number.isFinite(now.getTime())
  ) {
    throw new Error('Invalid PostgreSQL clock response');
  }

  return now;
}
