"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import PcrHistoryChart from "@/components/pcr/PcrHistoryChart";
import PcrOiFuturesChart from "@/components/pcr/PcrOiFuturesChart"; // for oi chart component
import PcrOiChangeChart from "@/components/pcr/PcrOiChangeChart"; // for oi change chart component
import PcrChangeChart from "@/components/pcr/PcrChangeChart"; // change in pcr today

interface PcrSnapshotRow {
  id: string;
  symbol: string;
  expiry: string;
  timestamp: string;
  pcr: number;
  totalCallOI: number;
  totalPutOI: number;
  maxPainStrike: number;
  futuresLTP: number;
}
// for change in pe and call oi
const IST_DATE_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
}); // gives YYYY-MM-DD in IST

interface OiChange {
  openingTime: string;
  callOpen: number;
  callNow: number;
  callChange: number;
  callPct: number;
  putOpen: number;
  putNow: number;
  putChange: number;
  putPct: number;
}

function getOiChange(rows: PcrSnapshotRow[]): OiChange | null {
  const sorted = rows
    .filter((r) => !Number.isNaN(new Date(r.timestamp).getTime()))
    .sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

  if (sorted.length === 0) return null;

  const latest = sorted[sorted.length - 1];
  const todayKey = IST_DATE_KEY.format(new Date(latest.timestamp));

  // First snapshot received on the same IST day as the latest snapshot
  const opening = sorted.find(
    (r) => IST_DATE_KEY.format(new Date(r.timestamp)) === todayKey,
  );

  if (!opening) return null;

  const callOpen = Number(opening.totalCallOI || 0);
  const putOpen = Number(opening.totalPutOI || 0);
  const callNow = Number(latest.totalCallOI || 0);
  const putNow = Number(latest.totalPutOI || 0);

  return {
    openingTime: opening.timestamp,
    callOpen,
    callNow,
    callChange: callNow - callOpen,
    callPct: callOpen > 0 ? ((callNow - callOpen) / callOpen) * 100 : 0,
    putOpen,
    putNow,
    putChange: putNow - putOpen,
    putPct: putOpen > 0 ? ((putNow - putOpen) / putOpen) * 100 : 0,
  };
}

interface PcrRange {
  high: number;
  highTime: string;
  low: number;
  lowTime: string;
  open: number;
  openTime: string;
  now: number;
  change: number; // points: now - open
  changePct: number; // % change vs open
}

function getPcrDayRange(rows: PcrSnapshotRow[]): PcrRange | null {
  const valid = rows.filter(
    (r) =>
      Number.isFinite(Number(r.pcr)) &&
      !Number.isNaN(new Date(r.timestamp).getTime()),
  );

  if (valid.length === 0) return null;

  // IST day of the most recent snapshot
  const latestMs = Math.max(
    ...valid.map((r) => new Date(r.timestamp).getTime()),
  );
  const todayKey = IST_DATE_KEY.format(new Date(latestMs));

  let high: PcrSnapshotRow | null = null;
  let low: PcrSnapshotRow | null = null;
  let first: PcrSnapshotRow | null = null; // first snapshot of the day
  let last: PcrSnapshotRow | null = null; // latest snapshot of the day

  const ms = (r: PcrSnapshotRow) => new Date(r.timestamp).getTime();

  for (const r of valid) {
    if (IST_DATE_KEY.format(new Date(r.timestamp)) !== todayKey) continue;

    if (!high || r.pcr > high.pcr) high = r;
    if (!low || r.pcr < low.pcr) low = r;
    if (!first || ms(r) < ms(first)) first = r;
    if (!last || ms(r) > ms(last)) last = r;
  }

  if (!high || !low || !first || !last) return null;

  const change = last.pcr - first.pcr;

  return {
    high: high.pcr,
    highTime: high.timestamp,
    low: low.pcr,
    lowTime: low.timestamp,
    open: first.pcr,
    openTime: first.timestamp,
    now: last.pcr,
    change,
    changePct: first.pcr !== 0 ? (change / first.pcr) * 100 : 0,
  };
}

function formatTimeIST(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
export default function DeltaPcrPage() {
  const [symbol, setSymbol] = useState(""); // selected underlying asset
  const [assets, setAssets] = useState<string[]>([]);
  const [expiries, setExpiries] = useState<string[]>(["ALL"]);
  const [expiry, setExpiry] = useState<string>("ALL");

  // PCR snapshot data
  const [rows, setRows] = useState<PcrSnapshotRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Auto-populate the expiry dropdown from whatever's actually stored for this symbol.
  useEffect(() => {
    let cancelled = false;
    async function loadAssets() {
      try {
        console.log("Fetching Delta PCR assets...");

        const res = await fetch("/api/delta-pcr/assets", {
          cache: "no-store",
        });

        console.log("Assets API HTTP status:", res.status);

        const json = await res.json();

        console.log("Assets API response:", json);

        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to load assets");
        }

        if (!cancelled) {
          setAssets(json.data);
          setSymbol((cur) => cur || json.data[0] || "");
        }
      } catch (error) {
        console.error("Delta PCR assets fetching failed:", error);
      }
    }
    loadAssets();
    const t = setInterval(loadAssets, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  // Extract unique expiry dates from PCR snapshot records
  // const expiries = useMemo(() => {
  //   const uniqueExpiries = Array.from(
  //     new Set(
  //       rows
  //         .map((row) => row.expiry)
  //         .filter(
  //           (value): value is string =>
  //             typeof value === "string" && value.length > 0,
  //         ),
  //     ),
  //   );

  //   // Keep ALL first, followed by actual expiry dates
  //   return ["ALL", ...uniqueExpiries.filter((exp) => exp !== "ALL").sort()];
  // }, [rows]);

  // Filter PCR records according to selected expiry
  const filteredRows = useMemo(() => {
    if (expiry === "ALL") {
      return rows.filter((row) => row.expiry === "ALL");
    }

    return rows.filter((row) => row.expiry === expiry);
  }, [rows, expiry]);
  // Poll every 10s once a symbol + expiry is selected.
  //   useEffect(() => {
  //     if (!symbol) return;
  //     let cancelled = false;
  //     setRows([]);
  //     (async () => {
  //       try {
  //         const res = await fetch(
  //           `/api/delta-pcr?asset=${symbol}&expiry=${encodeURIComponent(expiry)}&limit=9000`,
  //         );
  //         const json = await res.json();
  //         if (!cancelled && json.success) {
  //           setExpiries(json.data);
  //           setExpiry((cur) => (json.data.includes(cur) ? cur : "ALL"));
  //         }
  //       } catch (e) {
  //         console.error(e);
  //       }
  //     })();
  //     return () => {
  //       cancelled = true;
  //     };
  //   }, [symbol]);

  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/delta-pcr/expiries?asset=${encodeURIComponent(symbol)}`,
          { cache: "no-store" },
        );
        const json = await res.json();
        if (!cancelled && json.success) setExpiries(json.data);
      } catch (e) {
        console.error("Expiries fetch failed:", e);
      }
    };
    load();
    const t = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [symbol]);

  // Fetch PCR snapshots and refresh every 10 seconds
  // Fetch PCR snapshots and refresh every 10 seconds
  useEffect(() => {
    if (!symbol) return;

    let cancelled = false;
    let inFlight = false;
    const controller = new AbortController();

    setRows([]);
    setLoading(true);

    const fetchData = async () => {
      if (inFlight) return; // never overlap requests
      inFlight = true;
      try {
        const res = await fetch(
          `/api/delta-pcr?asset=${encodeURIComponent(symbol)}&expiry=${encodeURIComponent(expiry)}&days=3&bucket=60`,
          { cache: "no-store", signal: controller.signal },
        );

        const json = await res.json();

        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to fetch PCR data");
        }

        if (!cancelled) {
          const normalized: PcrSnapshotRow[] = (
            Array.isArray(json.data) ? json.data : []
          ).map((r: any) => ({
            ...r,
            futuresLTP: Number(r.futuresLTP ?? r.spotPrice ?? 0),
            maxPainStrike: Number(r.maxPainStrike ?? 0),
          }));
          setRows(normalized);
        }
      } catch (error) {
        if (!cancelled) console.error("Delta PCR fetching error:", error);
      } finally {
        inFlight = false;
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 10_000);

    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(interval);
    };
  }, [symbol, expiry]); // <-- expiry added

  //   const latest = rows[rows.length - 1];
  //   // for call put oi change
  //   const oiChange = useMemo(() => getOiChange(rows), [rows]);
  //   // getting high low  data
  //   const pcrRange = useMemo(() => getPcrDayRange(rows), [rows]);
  const latest = filteredRows[filteredRows.length - 1];

  const oiChange = useMemo(() => getOiChange(filteredRows), [filteredRows]);

  const pcrRange = useMemo(() => getPcrDayRange(filteredRows), [filteredRows]);

  return (
    // <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
    // {/* Full width of the page */}
    <div className="w-full p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-800/40 p-5 rounded-2xl border border-slate-800 backdrop-blur-sm shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-white">Delta PCR</h1>
          <p className="text-xs text-slate-400 mt-1">
            Delta Exchange India options — all expiries & per-expiry PCR &amp; —
            refreshes selected TF raw/1 minute seconds.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              setExpiry("ALL");
            }}
            className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200"
          >
            {assets.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            disabled={expiries.length === 0}
            className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 min-w-[150px]"
          >
            {expiries.map((exp) => (
              <option key={exp} value={exp}>
                {exp === "ALL" ? "All Expiries" : exp}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!expiry && (
        <div className="p-8 text-center bg-slate-900/40 rounded-xl border border-slate-800 text-sm text-slate-500">
          No stored data yet for {symbol}. Auto-capture runs 9:00–16:00 IST —
          check back once the market is open.
        </div>
      )}

      {expiry && (
        <>
          {/* <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"> */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <StatCard
              label="PCR"
              value={latest ? latest.pcr.toFixed(5) : "—"}
              subText={
                latest
                  ? latest.pcr > 1
                    ? "Put OI Higher"
                    : "Call OI is Higher"
                  : undefined
              }
              accent={latest && latest.pcr > 1 ? "emerald" : "rose"}
            />
            {/* <StatCard
              label="Max Pain"
              value={latest ? latest.maxPainStrike.toLocaleString() : "—"}
                accent="cyan"
            /> */}
            <StatCard
              // label={`${symbol} spot / Futures LTP`}
              label={`${symbol} spot LTP`}
              value={latest ? latest.futuresLTP.toFixed(2) : "—"}
              accent="indigo"
            />
            <StatCard
              label="Call OI / Put OI"
              value={
                latest
                  ? `${latest.totalCallOI.toLocaleString()} / ${latest.totalPutOI.toLocaleString()}`
                  : "—"
              }
              accent="slate"
            />
            {/* temporarily removing  */}
            {/* <PcrRangeCard range={pcrRange} /> */}
          </div>
          {/* ROW 1: PCR (full data)  |  Change in PCR (today) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <CollapsibleChart title="PCR vs Futures" className="min-w-0">
              {filteredRows.length > 1 ? (
                <PcrHistoryChart data={filteredRows} />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  {loading
                    ? "Loading chart data…"
                    : "Waiting for more samples to plot a trend…"}
                </div>
              )}
            </CollapsibleChart>

            <CollapsibleChart
              title="Change in PCR vs Futures (today)"
              className="min-w-0"
            >
              {filteredRows.length > 1 ? (
                <PcrChangeChart data={filteredRows} />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  {loading
                    ? "Loading chart data…"
                    : "Waiting for more samples to plot a trend…"}
                </div>
              )}
            </CollapsibleChart>
          </div>{" "}
          {/* end of ROW 1 grid */}
          {/* CHANGE IN OI CARDS (summary, above the charts) */}
          {oiChange && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <OiChangeCard
                label="Change in Call OI"
                change={oiChange.callChange}
                pct={oiChange.callPct}
                open={oiChange.callOpen}
                now={oiChange.callNow}
                openingTime={oiChange.openingTime}
                accent="rose"
              />
              <OiChangeCard
                label="Change in Put OI"
                change={oiChange.putChange}
                pct={oiChange.putPct}
                open={oiChange.putOpen}
                now={oiChange.putNow}
                openingTime={oiChange.openingTime}
                accent="emerald"
              />
              {/* NEW: PCR based on change in Put OI / change in Call OI */}
              <PcrFromOiChangeCard
                callChange={oiChange.callChange}
                putChange={oiChange.putChange}
                callOpen={oiChange.callOpen}
                putOpen={oiChange.putOpen}
                callNow={oiChange.callNow}
                putNow={oiChange.putNow}
              />
            </div>
          )}
          {/* ROW 2: Call/Put OI (full data)  |  Change in OI (today) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <CollapsibleChart
              title="Call OI / Put OI vs Futures"
              className="min-w-0"
            >
              {filteredRows.length > 1 ? (
                <PcrOiFuturesChart data={filteredRows} />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  {loading
                    ? "Loading chart data…"
                    : "Waiting for more samples to plot a trend…"}
                </div>
              )}
            </CollapsibleChart>

            <CollapsibleChart
              title="Change in OI (today, from first tick)"
              className="min-w-0"
            >
              {filteredRows.length > 1 ? (
                <PcrOiChangeChart data={filteredRows} />
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  {loading
                    ? "Loading chart data…"
                    : "Waiting for more samples to plot a trend…"}
                </div>
              )}
            </CollapsibleChart>
          </div>
          {/* charts components added end */}
          {latest && (
            <div className="text-[11px] text-slate-500 font-mono">
              Last updated:{" "}
              {new Date(latest.timestamp).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  subText,
  accent,
}: {
  label: string;
  value: string;
  subText?: string;
  accent: string;
}) {
  const colors: Record<string, string> = {
    emerald: "text-emerald-400 border-emerald-800 bg-emerald-950/40",
    rose: "text-rose-400 border-rose-800 bg-rose-950/40",
    cyan: "text-cyan-400 border-cyan-800 bg-cyan-950/40",
    indigo: "text-indigo-400 border-indigo-800 bg-indigo-950/40",
    slate: "text-slate-300 border-slate-700 bg-slate-900/60",
  };
  return (
    <div className={`rounded-xl border p-4 ${colors[accent]}`}>
      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans mb-1">
        {label}
      </div>
      <div className="text-lg font-bold font-mono">{value}</div>

      {subText && (
        <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide">
          {subText}
        </div>
      )}
    </div>
  );
}

function CollapsibleChart({
  title,
  children,
  defaultOpen = true,
  className = "",
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`bg-slate-900/60 border border-slate-800 rounded-2xl p-4 ${className}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between text-left"
        aria-expanded={open}
      >
        <span className="text-sm font-semibold text-slate-200">{title}</span>

        <svg
          className={`w-4 h-4 text-slate-400 transition-transform ${
            open ? "" : "rotate-180"
          }`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          {/* arrow up when open, flips to arrow down when collapsed */}
          <path d="M5.23 12.79a.75.75 0 001.06 0L10 9.06l3.71 3.73a.75.75 0 101.06-1.06l-4.24-4.27a.75.75 0 00-1.06 0L5.23 11.73a.75.75 0 000 1.06z" />
        </svg>
      </button>

      {/* hidden (not unmounted) so the chart keeps its state and resizes when reopened */}
      <div className={open ? "mt-3" : "hidden"}>{children}</div>
    </div>
  );
}

function OiChangeCard({
  label,
  change,
  pct,
  open,
  now,
  openingTime,
  accent,
}: {
  label: string;
  change: number;
  pct: number;
  open: number;
  now: number;
  openingTime: string;
  accent: "rose" | "emerald";
}) {
  const colors = {
    rose: "text-rose-400 border-rose-800 bg-rose-950/40",
    emerald: "text-emerald-400 border-emerald-800 bg-emerald-950/40",
  };

  const sign = change > 0 ? "+" : "";
  const openTimeIST = new Date(openingTime).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return (
    <div className={`rounded-xl border px-4 py-3 ${colors[accent]}`}>
      <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
        {label}
      </div>

      <div className="flex items-baseline gap-2">
        <div className="text-lg font-bold font-mono">
          {sign}
          {change.toLocaleString("en-IN")}
        </div>

        <div className="text-xs font-mono font-semibold">
          {sign}
          {pct.toFixed(2)}%
        </div>
      </div>

      <div className="mt-2 flex justify-between text-[10px] font-mono text-slate-400">
        <span>
          Open ({openTimeIST}): {open.toLocaleString("en-IN")}
        </span>
        <span>Now: {now.toLocaleString("en-IN")}</span>
      </div>
    </div>
  );
}

function PcrFromOiChangeCard({
  callChange,
  putChange,
  callOpen,
  putOpen,
  callNow,
  putNow,
}: {
  callChange: number;
  putChange: number;
  callOpen: number;
  putOpen: number;
  callNow: number;
  putNow: number;
}) {
  const overallPcr = callNow > 0 ? putNow / callNow : 0;
  const openPcr = callOpen > 0 ? putOpen / callOpen : 0;

  // Ratio only makes sense when both sides moved in the same direction
  const sameDirection =
    (callChange > 0 && putChange > 0) || (callChange < 0 && putChange < 0);
  const changePcr = sameDirection ? putChange / callChange : null;

  let label = "No change yet";
  let tone: "emerald" | "rose" | "slate" = "slate";

  if (callChange > 0 && putChange > 0) {
    if (putChange > callChange) {
      label = "Fresh Put OI higher";
      tone = "emerald";
    } else {
      label = "Fresh Call OI higher";
      tone = "rose";
    }
  } else if (callChange < 0 && putChange < 0) {
    label = "Both sides unwinding";
  } else if (putChange > 0 && callChange <= 0) {
    label = "Put build-up, Call unwinding";
    tone = "emerald";
  } else if (callChange > 0 && putChange <= 0) {
    label = "Call build-up, Put unwinding";
    tone = "rose";
  }

  const colors = {
    emerald: "text-emerald-400 border-emerald-800 bg-emerald-950/40",
    rose: "text-rose-400 border-rose-800 bg-rose-950/40",
    slate: "text-cyan-400 border-cyan-800 bg-cyan-950/40",
  };

  return (
    <div className={`rounded-xl border px-4 py-3 ${colors[tone]}`}>
      <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
        PCR from Change in OI
      </div>

      <div className="flex items-baseline gap-2">
        <div className="text-lg font-bold font-mono">
          {changePcr !== null ? changePcr.toFixed(4) : "—"}
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-wide">
          {label}
        </div>
      </div>

      <div className="mt-2 flex justify-between text-[10px] font-mono text-slate-400">
        <span>Open PCR: {openPcr.toFixed(4)}</span>
        <span>Overall PCR: {overallPcr.toFixed(4)}</span>
      </div>
    </div>
  );
}
{
  /* <-- this closing brace belongs here, ends OiChangeCard */
}

function PcrRangeCard({ range }: { range: PcrRange | null }) {
  const up = range ? range.change >= 0 : true;
  const sign = range && range.change > 0 ? "+" : "";

  return (
    <div className="col-span-2 sm:col-span-1 rounded-xl border p-4 text-amber-400 border-amber-800 bg-amber-950/40">
      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans mb-1">
        PCR Day High / Low / Change
      </div>

      {range ? (
        <div className="space-y-0.5 font-mono">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold text-emerald-400">
              H {range.high.toFixed(4)}
            </span>
            <span className="text-[10px] text-slate-400">
              {formatTimeIST(range.highTime)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold text-rose-400">
              L {range.low.toFixed(4)}
            </span>
            <span className="text-[10px] text-slate-400">
              {formatTimeIST(range.lowTime)}
            </span>
          </div>

          {/* Change during the day */}
          <div className="mt-1.5 pt-1.5 border-t border-slate-700/60">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`text-sm font-bold ${
                  up ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {sign}
                {range.change.toFixed(4)}
              </span>
              <span
                className={`text-xs font-semibold ${
                  up ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {sign}
                {range.changePct.toFixed(2)}%
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              Open {range.open.toFixed(4)} ({formatTimeIST(range.openTime)})
            </div>
          </div>
        </div>
      ) : (
        <div className="text-lg font-bold font-mono">—</div>
      )}
    </div>
  );
}
