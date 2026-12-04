import type { Db } from "mongodb";
import { COLLECTIONS } from "./client.js";

const ACCOUNT = /^[a-z_][a-z0-9_]{0,63}$/;
const ROLE = "pagaqr_application";
// Users that belong to the deployment itself, never to one store's application.
const RESERVED = new Set(["root", "admin", "__system"]);

/**
 * Grants the user the application connects with exactly what pagaqr needs, on the collections of
 * `db`, through a role of that database. The history — notices, confirmations, incidents,
 * resolutions and the timeline — is insert-only for it, and nothing may be removed. It gets no
 * action to create, index, alter or drop anything: preparing the database is the owner's job. The
 * user must already exist in `db`.
 */
export async function grantApplicationAccount(db: Db, user: string): Promise<void> {
  if (!ACCOUNT.test(user) || RESERVED.has(user))
    throw new Error("The application account must be a plain lowercase name of its own");
  const on = (collection: string, actions: string[]) => ({
    resource: { db: db.databaseName, collection },
    actions,
  });
  const readWrite = ["find", "insert", "update"];
  const append = ["find", "insert"];
  const privileges = [
    on(COLLECTIONS.attempts, readWrite),
    on(COLLECTIONS.fulfillments, readWrite),
    on(COLLECTIONS.events, append),
    on(COLLECTIONS.confirmations, append),
    on(COLLECTIONS.incidents, append),
    on(COLLECTIONS.resolutions, append),
    on(COLLECTIONS.timeline, append),
    on(COLLECTIONS.counters, readWrite),
    on(COLLECTIONS.locks, readWrite),
    on(COLLECTIONS.migrations, ["find"]),
  ];
  const roles = (await db.command({ rolesInfo: ROLE })) as { roles?: unknown[] };
  if ((roles.roles ?? []).length === 0) await db.command({ createRole: ROLE, privileges, roles: [] });
  else await db.command({ updateRole: ROLE, privileges, roles: [] });
  await db.command({ grantRolesToUser: user, roles: [ROLE] });
}
