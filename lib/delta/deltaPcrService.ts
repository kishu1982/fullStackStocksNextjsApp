import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source"; // adjust path

const DELTA_URL =
  "https://api.india.delta.exchange/v2/tickers?contract_types=call_options,put_options";

const IST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

// const ALL_RETENTION_DAYS = 2; // keep "ALL" rows for 3 days, then delete
const RETENTION_DAYS = 2; // delete ANY snapshot older than this, whatever its expiry
// C-BTC-65000-041226  ->  [1]=C/P [2]=asset [3]=DD [4]=MM [5]=YY
const SYMBOL_RE = /^([CP])-([A-Z0-9]+)-[\d.]+-(\d{2})(\d{2})(\d{2})$/;

interface Bucket {
  call: number;
  put: number;
}
const empty = (): Bucket => ({ call: 0, put: 0 });
const pcrOf = (b: Bucket) => (b.call > 0 ? b.put / b.call : 0);

export async function captureDeltaPcr() {
  const res = await fetch(DELTA_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Delta API ${res.status}`);
  const json = await res.json();
  const tickers = json?.result;
  if (!Array.isArray(tickers)) throw new Error("Delta API: bad payload");

  const now = new Date();
  now.setMilliseconds(0);
  const todayKey = IST_DATE.format(now);

  const assets = new Map<
    string,
    { spot: number; all: Bucket; exp: Map<string, Bucket> }
  >();

  for (const t of tickers) {
    const m = SYMBOL_RE.exec(t?.symbol ?? "");
    if (!m) continue;

    const oi = Number(t.oi_contracts);
    if (!Number.isFinite(oi)) continue;

    const expiry = `20${m[5]}-${m[4]}-${m[3]}`;
    if (expiry < todayKey) continue; // never store already-expired expiries

    const asset = String(t.underlying_asset_symbol || m[2]).toUpperCase();
    let a = assets.get(asset);
    if (!a) {
      a = { spot: 0, all: empty(), exp: new Map() };
      assets.set(asset, a);
    }

    const spot = Number(t.spot_price);
    if (!a.spot && Number.isFinite(spot) && spot > 0) a.spot = spot;

    let e = a.exp.get(expiry);
    if (!e) {
      e = empty();
      a.exp.set(expiry, e);
    }

    const side = m[1] === "C" ? "call" : "put";
    a.all[side] += oi;
    e[side] += oi;
  }

  const rows: any[] = [];
  const base = { timestamp: now, dateKeyIST: todayKey, createdAt: now };

  for (const [underlying, a] of assets) {
    rows.push({
      ...base,
      underlying,
      expiry: "ALL",
      pcr: pcrOf(a.all),
      totalCallOI: a.all.call,
      totalPutOI: a.all.put,
      spotPrice: a.spot,
    });
    for (const [expiry, b] of a.exp) {
      rows.push({
        ...base,
        underlying,
        expiry,
        pcr: pcrOf(b),
        totalCallOI: b.call,
        totalPutOI: b.put,
        spotPrice: a.spot,
      });
    }
  }

  if (rows.length === 0) return 0;
  const repo = await getDeltaPcrSnapshotRepository();
  await repo.insertMany(rows);
  return rows.length;
}

// delete every per-expiry row whose expiry date is before today (IST)

// export async function cleanupExpiredDeltaPcr() {
//   const todayKey = IST_DATE.format(new Date());
//   const repo = await getDeltaPcrSnapshotRepository();

//   // 1) Expired contracts only: specific expiry date strictly before today (IST).
//   //    "ALL" is excluded explicitly, so it can never match here.
//   const expired = await repo.deleteMany({
//     $and: [{ expiry: { $ne: "ALL" } }, { expiry: { $lt: todayKey } }],
//   });

//   // 2) "ALL" rows: delete only if older than 3 days.
//   const cutoff = new Date(
//     Date.now() - ALL_RETENTION_DAYS * 24 * 60 * 60 * 1000,
//   );
//   const oldAll = await repo.deleteMany({
//     expiry: "ALL",
//     createdAt: { $lt: cutoff },
//   });

//   console.log(
//     `[DeltaPCR] cleanup: removed ${expired.deletedCount ?? 0} expired-contract rows, ` +
//       `${oldAll.deletedCount ?? 0} old ALL rows (> ${ALL_RETENTION_DAYS}d)`,
//   );
// }

export async function cleanupExpiredDeltaPcr() {
  const todayKey = IST_DATE.format(new Date());
  const repo = await getDeltaPcrSnapshotRepository();

  // 1) Expired contracts: expiry date strictly before today (IST). "ALL" excluded.
  const expired = await repo.deleteMany({
    $and: [{ expiry: { $ne: "ALL" } }, { expiry: { $lt: todayKey } }],
  });

  // 2) Retention: ANY row (ALL or per-expiry) older than RETENTION_DAYS.
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const old = await repo.deleteMany({ timestamp: { $lt: cutoff } });

  console.log(
    `[DeltaPCR] cleanup: removed ${expired.deletedCount ?? 0} expired-contract rows, ` +
      `${old.deletedCount ?? 0} rows older than ${RETENTION_DAYS}d`,
  );
}
// old version, kept for reference which delete all data older than today, including the "ALL" row
// export async function cleanupExpiredDeltaPcr() {
//   const todayKey = IST_DATE.format(new Date());
//   const repo = await getDeltaPcrSnapshotRepository();
//   const r = await repo.deleteMany({ expiry: { $ne: "ALL", $lt: todayKey } });
//   console.log(
//     `[DeltaPCR] cleanup: removed ${r.deletedCount ?? 0} expired rows`,
//   );
// }
