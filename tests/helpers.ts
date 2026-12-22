import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { setName, startSession } from "@/server/auth";

/**
 * A fresh Postgres with all migrations applied. Each test file gets its own.
 * In memory (PGlite) by default. With TEST_DATABASE_URL (CI does this too) it's a new database on that server, through
 * the driver production uses: the two drivers differ, e.g. postgres-js rejects a raw Date in a sql`` template.
 */
export async function testDb(): Promise<Db> {
  if (process.env.TEST_DATABASE_URL) return realTestDb(process.env.TEST_DATABASE_URL);
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

async function realTestDb(serverUrl: string): Promise<Db> {
  const name = `wholl_test_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(serverUrl, { max: 1 });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const db = drizzlePostgres(postgres(url.href, { max: 5, onnotice: () => {} }), { schema });
  await migratePostgres(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

let n = 0;
/** Makes a new user with a name and a session (as Sign in with Apple would) and returns them with the token. */
export async function signUp(db: Db, name = `User${++n}`, now = new Date()) {
  const [row] = await db
    .insert(schema.users)
    .values({ email: `${name.toLowerCase()}-${++n}@example.com`, appleSub: `apple-${n}-${name}` })
    .returning();
  const { sessionToken } = await startSession(db, row.id, now);
  await setName(db, { id: row.id, email: row.email, name: null }, name);
  return { user: { id: row.id, email: row.email, name, emailAlerts: row.emailAlerts }, sessionToken };
}

/** Gives someone an active Who'll Pro subscription (as if bought in the app), so their groups can have 5+ people. */
export async function givePro(db: Db, userId: string, expiresAt = new Date("2099-01-01T00:00:00Z")) {
  const id = `test-${userId}`;
  await db
    .insert(schema.subscriptions)
    .values({
      originalTransactionId: id,
      userId,
      productId: "app.wholl.ios.pro.yearly",
      transactionId: id,
      environment: "Sandbox",
      purchasedAt: new Date("2026-01-01T00:00:00Z"),
      expiresAt,
    })
    .onConflictDoUpdate({ target: schema.subscriptions.originalTransactionId, set: { expiresAt, revokedAt: null } });
}
