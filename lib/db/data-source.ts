// to fixe mongo db DNS SRV issue in windows
import dns from "node:dns";

// imports
import { DeltaPcrSnapshot } from "./entities/DeltaPcrSnapshot.entity";

// if (process.env.NODE_ENV === "production") {
//   dns.setServers(["8.8.8.8", "8.8.4.4"]);
// }
dns.setServers(["8.8.8.8", "8.8.4.4"]);

// then existing code
import "reflect-metadata";
import { DataSource } from "typeorm";

import { User } from "./entities/User.entity";
import { BrokerToken } from "./entities/BrokerToken.entity";
import { PcrSnapshot } from "./entities/PcrSnapshot.entity";

declare global {
  // eslint-disable-next-line no-var
  var __typeormDataSource: DataSource | undefined;

  // Prevent multiple simultaneous initialize() calls during
  // Next.js development / Turbopack HMR.
  // eslint-disable-next-line no-var
  var __typeormDataSourceInitPromise: Promise<DataSource> | undefined;
}

function createDataSource(): DataSource {
  console.log("🔍 TypeORM entities:", {
    User: User?.name,
    BrokerToken: BrokerToken?.name,
    PcrSnapshot: PcrSnapshot?.name,
  });

  // dynamic database name
  const baseDbName = process.env.MONGODB_DB;
  const brokerClientId = process.env.BROKER_CLIENT_ID;

  if (!baseDbName) {
    throw new Error("MONGODB_DB is not defined");
  }

  if (!brokerClientId) {
    throw new Error("BROKER_CLIENT_ID is not defined");
  }

  const databaseName = `${baseDbName}${brokerClientId}`;

  return new DataSource({
    type: "mongodb",
    url: process.env.MONGODB_URI,
    // database: process.env.MONGODB_DB,
    database: databaseName,

    // family: 4,
    synchronize: true,

    // entities: [User, BrokerToken, PcrSnapshot],
    // in createDataSource():
    entities: [User, BrokerToken, PcrSnapshot, DeltaPcrSnapshot],
  });
}

async function initializeDataSource(ds: DataSource): Promise<DataSource> {
  if (!ds.isInitialized) {
    await ds.initialize();
  }

  console.log(
    "✅ TypeORM registered entities:",
    ds.entityMetadatas.map((metadata) => metadata.name),
  );

  /*
   * Create indexes only after the DataSource is initialized.
   *
   * These are non-fatal if MongoDB reports that an
   * equivalent index already exists.
   */
  try {
    const tokenRepo = ds.getMongoRepository(BrokerToken);

    await tokenRepo.createCollectionIndex(
      { expiresAtDate: 1 },
      {
        expireAfterSeconds: 0,
      },
    );

    await tokenRepo.createCollectionIndex(
      { uid: 1 },
      {
        unique: true,
      },
    );

    const pcrRepo = ds.getMongoRepository(PcrSnapshot);

    await pcrRepo.createCollectionIndex({
      symbol: 1,
      expiry: 1,
      timestamp: 1,
    });

    await pcrRepo.createCollectionIndex({
      dateKeyIST: 1,
    });

    // in initializeDataSource(), inside the try block, after the pcrRepo indexes:
    const deltaRepo = ds.getMongoRepository(DeltaPcrSnapshot);
    await deltaRepo.createCollectionIndex({
      underlying: 1,
      expiry: 1,
      timestamp: 1,
    });
    await deltaRepo.createCollectionIndex({ expiry: 1 });
  } catch (err: any) {
    console.warn("MongoDB collection index note:", err?.message || err);
  }

  return ds;
}

/**
 * Returns the Mongo repository for PcrSnapshot, resolved by entity NAME
 * ("PcrSnapshot") rather than by class reference.
 *
 * Why: in Next.js dev mode, HMR re-evaluates PcrSnapshot.entity.ts on file
 * changes and produces a brand-new class object each time. The cached
 * DataSource is intentionally kept alive across these reloads, so its
 * metadata map still points at the ORIGINAL class object. Calling
 * ds.getMongoRepository(PcrSnapshot) with a freshly-imported class
 * reference then fails with:
 *   EntityMetadataNotFoundError: No metadata for "PcrSnapshot" was found.
 *
 * TypeORM keys its metadata by target.name as well as by the class itself,
 * so looking the repo up by the string name avoids the mismatch entirely.
 */
export async function getPcrSnapshotRepository() {
  const ds = await getDataSource();
  return ds.getMongoRepository<PcrSnapshot>("PcrSnapshot");
}

// new export, next to getPcrSnapshotRepository:
export async function getDeltaPcrSnapshotRepository() {
  const ds = await getDataSource();
  return ds.getMongoRepository<DeltaPcrSnapshot>("DeltaPcrSnapshot");
}

export async function getDataSource(): Promise<DataSource> {
  /*
   * ---------------------------------------------------------
   * IMPORTANT FOR NEXT.JS DEV / TURBOPACK
   *
   * Do NOT destroy an existing DataSource just because the
   * current HMR PcrSnapshot class reference is different.
   *
   * Destroying it can close MongoDB while the PCR scheduler
   * is currently saving a snapshot.
   * ---------------------------------------------------------
   */

  let ds = global.__typeormDataSource;

  /*
   * Existing initialized connection.
   *
   * We deliberately return it even if the current HMR module
   * has produced a different PcrSnapshot class reference.
   */
  if (ds?.isInitialized) {
    return ds;
  }

  /*
   * Existing DataSource object is still initializing.
   *
   * Wait for the same initialization instead of starting
   * another MongoDB connection.
   */
  if (ds && !ds.isInitialized && global.__typeormDataSourceInitPromise) {
    return global.__typeormDataSourceInitPromise;
  }

  /*
   * Create the singleton if one doesn't exist.
   */
  if (!ds) {
    ds = createDataSource();

    global.__typeormDataSource = ds;
  }

  /*
   * Prevent concurrent initialization.
   */
  if (!global.__typeormDataSourceInitPromise) {
    global.__typeormDataSourceInitPromise = initializeDataSource(ds)
      .then((initialized) => {
        global.__typeormDataSource = initialized;

        return initialized;
      })
      .catch((err) => {
        // Clear the cached DataSource so the next call creates a fresh one
        // instead of retrying with the broken reference.
        global.__typeormDataSource = undefined;
        throw err;
      })
      .finally(() => {
        global.__typeormDataSourceInitPromise = undefined;
      });
  }

  return global.__typeormDataSourceInitPromise;
}
