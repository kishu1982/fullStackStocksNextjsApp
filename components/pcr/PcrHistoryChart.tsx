"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  LineSeries,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";

interface Row {
  timestamp: string;
  pcr: number;
  futuresLTP: number;
  totalCallOI: number;
  totalPutOI: number;
  maxPainStrike: number;
}

interface PcrHistoryChartProps {
  data: Row[];
}

interface TooltipData {
  visible: boolean;
  x: number;
  y: number;
  timestamp: string;
  pcr?: number;
  futuresLTP?: number;
  totalCallOI?: number;
  totalPutOI?: number;
  maxPainStrike?: number;
  trend?: "bullish" | "bearish";
}

const INDIA_TIME_ZONE = "Asia/Kolkata";

const INDIA_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: INDIA_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

// const IST_FORMATTER = new Intl.DateTimeFormat("en-IN", {
//   timeZone: "Asia/Kolkata",
//   day: "2-digit",
//   month: "short",
//   year: "numeric",
//   hour: "2-digit",
//   minute: "2-digit",
//   second: "2-digit",
//   hour12: false,
// });

const INDIA_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  timeZone: INDIA_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function toChartTime(timestamp: string): UTCTimestamp {
  return Math.floor(new Date(timestamp).getTime() / 1000) as UTCTimestamp;
}

// function formatIST(timestamp: string) {
//   return `${IST_FORMATTER.format(new Date(timestamp))} IST`;
// }
function formatIndiaTime(timestamp: string | Date) {
  return `${INDIA_DATE_TIME_FORMATTER.format(new Date(timestamp))} IST`;
}

// to show trend bulish bearish in tool tip
function getTrend(
  previous: Row | undefined,
  current: Row,
): "bullish" | "bearish" {
  // First point: use bullish as the default
  if (!previous) {
    return "bullish";
  }

  const pcrIncreasing = current.pcr > previous.pcr;
  const pcrDecreasing = current.pcr < previous.pcr;

  const priceIncreasing = current.futuresLTP > previous.futuresLTP;

  const priceDecreasing = current.futuresLTP < previous.futuresLTP;

  // PCR ↑ + Futures ↑ = Bullish
  // PCR ↓ + Futures ↑ = Bullish
  if (
    (pcrIncreasing && priceIncreasing) ||
    (pcrDecreasing && priceIncreasing)
  ) {
    return "bullish";
  }

  // PCR ↑ + Futures ↓ = Bearish
  // PCR ↓ + Futures ↓ = Bearish
  if (
    (pcrIncreasing && priceDecreasing) ||
    (pcrDecreasing && priceDecreasing)
  ) {
    return "bearish";
  }

  return "bullish";
}

//1-minute aggregation function
// function aggregateToOneMinute(rows: Row[]): Row[] {
//   if (!rows.length) return [];

//   const buckets = new Map<number, Row>();

//   for (const row of rows) {
//     const timestampMs = new Date(row.timestamp).getTime();

//     if (!Number.isFinite(timestampMs)) continue;

//     // Start of the minute.
//     const minuteTimestampMs = Math.floor(timestampMs / 60_000) * 60_000;

//     // Keep the LAST snapshot in each minute.
//     buckets.set(minuteTimestampMs, row);
//   }

//   return Array.from(buckets.entries())
//     .sort(([a], [b]) => a - b)
//     .map(([minuteTimestampMs, row]) => ({
//       ...row,

//       // Give the aggregated point the exact beginning
//       // of its 1-minute candle.
//       timestamp: new Date(minuteTimestampMs).toISOString(),
//     }));
// }
type Timeframe = "default" | "1m" | "3m";

const TIMEFRAME_MINUTES: Record<Exclude<Timeframe, "default">, number> = {
  "1m": 1,
  "3m": 3,
};

// N-minute aggregation function
function aggregateToMinutes(rows: Row[], minutes: number): Row[] {
  if (!rows.length) return [];

  const bucketMs = minutes * 60_000;
  const buckets = new Map<number, Row>();

  for (const row of rows) {
    const timestampMs = new Date(row.timestamp).getTime();

    if (!Number.isFinite(timestampMs)) continue;

    // Start of the N-minute bucket.
    const bucketStartMs = Math.floor(timestampMs / bucketMs) * bucketMs;

    // Keep the LAST snapshot in each bucket.
    buckets.set(bucketStartMs, row);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a - b)
    .map(([bucketStartMs, row]) => ({
      ...row,
      timestamp: new Date(bucketStartMs).toISOString(),
    }));
}
export default function PcrHistoryChart({ data }: PcrHistoryChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // const markersRef = useRef<ReturnType<typeof createSeriesMarkers> | null>(
  //   null,
  // );

  const chartRef = useRef<IChartApi | null>(null);
  const pcrSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  // const dataRef = useRef<Row[]>(data);
  const dataRef = useRef<Row[]>(data);

  const [tooltip, setTooltip] = useState<TooltipData>({
    visible: false,
    x: 0,
    y: 0,
    timestamp: "",
  });

  // const [timeframe, setTimeframe] = useState<"default" | "1m">("default");
  const [timeframe, setTimeframe] = useState<Timeframe>("default");
  /*
   * ---------------------------------------------------------
   * CREATE CHART
   * ---------------------------------------------------------
   */
  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;

    const chart = createChart(container, {
      autoSize: true,

      layout: {
        attributionLogo: false, // 👈 This hides the TradingView watermark/logo
        background: {
          color: "transparent",
        },
        textColor: "#94a3b8",
        fontFamily: "monospace",
        fontSize: 11,
      },

      grid: {
        vertLines: {
          color: "rgba(51, 65, 85, 0.35)",
        },
        horzLines: {
          color: "rgba(51, 65, 85, 0.35)",
        },
      },

      crosshair: {
        mode: CrosshairMode.Magnet,

        vertLine: {
          color: "#64748b",
          width: 1,
          style: 2,
          labelBackgroundColor: "#0f172a",
        },

        horzLine: {
          color: "#64748b",
          width: 1,
          style: 2,
          labelBackgroundColor: "#0f172a",
        },
      },

      rightPriceScale: {
        visible: true,
        borderColor: "#334155",
        scaleMargins: {
          top: 0.1,
          bottom: 0.1,
        },
      },

      leftPriceScale: {
        visible: true,
        borderColor: "#334155",
        scaleMargins: {
          top: 0.1,
          bottom: 0.1,
        },
      },

      timeScale: {
        borderColor: "#334155",

        timeVisible: true,
        secondsVisible: true,

        // Force the bottom time-axis labels to display IST.
        tickMarkFormatter: (time: any, tickMarkType: number) => {
          const date =
            typeof time === "number" ? new Date(time * 1000) : new Date(time);
          // 0=Year 1=Month 2=DayOfMonth 3=Time 4=TimeWithSeconds
          if (tickMarkType <= 2) {
            return new Intl.DateTimeFormat("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "2-digit",
              month: "short",
            }).format(date);
          }
          return new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(date);
        },

        rightOffset: 5,

        barSpacing: 8,

        minBarSpacing: 2,

        lockVisibleTimeRangeOnResize: true,
      },

      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },

      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: true,
        axisDoubleClickReset: true,
      },

      localization: {
        // timeFormatter: (time: any) => {
        //   const date =
        //     typeof time === "number" ? new Date(time * 1000) : new Date(time);

        //   // return IST_FORMATTER.format(date);
        //   return INDIA_TIME_FORMATTER.format(date);
        // },
        timeFormatter: (time: any) => {
          const date =
            typeof time === "number" ? new Date(time * 1000) : new Date(time);

          return `${INDIA_TIME_FORMATTER.format(date)} IST`;
        },
      },
    });

    chartRef.current = chart;

    /*
     * PCR — LEFT SCALE
     */
    const pcrSeries = chart.addSeries(LineSeries, {
      color: "#22c55e",

      lineWidth: 2,

      priceScaleId: "left",

      priceFormat: {
        type: "price",
        precision: 4,
        minMove: 0.0001,
      },

      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,

      lastValueVisible: true,
      priceLineVisible: false,
    });

    /*
     * FUTURES — RIGHT SCALE
     */
    const priceSeries = chart.addSeries(LineSeries, {
      color: "#818cf8",

      lineWidth: 2,

      lineStyle: 2,

      priceScaleId: "right",

      priceFormat: {
        type: "price",
        precision: 4,
        minMove: 0.0001,
      },

      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,

      lastValueVisible: true,
      priceLineVisible: false,
    });

    pcrSeriesRef.current = pcrSeries;
    // priceSeriesRef.current = priceSeries;
    // priceSeriesRef.current = priceSeries; // for showing signal
    priceSeriesRef.current = priceSeries;

    /*
     * ---------------------------------------------------------
     * CROSSHAIR / TOOLTIP
     * ---------------------------------------------------------
     */
    const handleCrosshairMove = (param: any) => {
      if (
        !param.point ||
        param.point.x < 0 ||
        param.point.y < 0 ||
        !containerRef.current
      ) {
        setTooltip((previous) => ({
          ...previous,
          visible: false,
        }));

        return;
      }

      const timestamp = param.time;

      if (timestamp === undefined) {
        setTooltip((previous) => ({
          ...previous,
          visible: false,
        }));

        return;
      }

      const row = findNearestRow(dataRef.current, Number(timestamp));

      // data for tool tip for signal bearish bullish
      const rows = dataRef.current;

      const rowIndex = rows.findIndex(
        (item) => item.timestamp === row?.timestamp,
      );

      const trend = row
        ? getTrend(rowIndex > 0 ? rows[rowIndex - 1] : undefined, row)
        : undefined;
      // signal defining ends

      if (!row) {
        setTooltip((previous) => ({
          ...previous,
          visible: false,
        }));

        return;
      }

      const containerWidth = container.clientWidth;
      const containerHeight = container.clientHeight;

      /*
       * Keep tooltip inside chart.
       */
      const tooltipWidth = 235;
      const tooltipHeight = 165;

      let x = param.point.x + 15;
      let y = param.point.y + 15;

      if (x + tooltipWidth > containerWidth) {
        x = param.point.x - tooltipWidth - 15;
      }

      if (y + tooltipHeight > containerHeight) {
        y = param.point.y - tooltipHeight - 15;
      }

      x = Math.max(5, x);
      y = Math.max(5, y);

      setTooltip({
        visible: true,
        x,
        y,
        timestamp: row.timestamp,
        pcr: row.pcr,
        futuresLTP: row.futuresLTP,
        totalCallOI: row.totalCallOI,
        totalPutOI: row.totalPutOI,
        maxPainStrike: row.maxPainStrike,
        trend,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);

    /*
     * Hide tooltip when mouse leaves chart.
     */
    const handleMouseLeave = () => {
      setTooltip((previous) => ({
        ...previous,
        visible: false,
      }));
    };

    container.addEventListener("mouseleave", handleMouseLeave);

    /*
     * Cleanup
     */
    return () => {
      container.removeEventListener("mouseleave", handleMouseLeave);

      chart.unsubscribeCrosshairMove(handleCrosshairMove);

      // markersRef.current = null;
      chart.remove();

      chartRef.current = null;
      pcrSeriesRef.current = null;
      priceSeriesRef.current = null;
    };
  }, []);

  /*
   * ---------------------------------------------------------
   * UPDATE DATA
   * ---------------------------------------------------------
   */
  useEffect(() => {
    dataRef.current = data;

    const pcrSeries = pcrSeriesRef.current;
    const priceSeries = priceSeriesRef.current;
    const chart = chartRef.current;

    if (!pcrSeries || !priceSeries || !chart) return;

    const timeScale = chart.timeScale();

    /*
     * Empty data
     */
    if (!data || data.length === 0) {
      pcrSeries.setData([]);
      priceSeries.setData([]);
      return;
    }

    /*
     * Sort oldest -> newest
     */
    const sortedData = [...data]
      .filter(
        (row) =>
          Number.isFinite(Number(row.pcr)) &&
          Number.isFinite(Number(row.futuresLTP)) &&
          !Number.isNaN(new Date(row.timestamp).getTime()),
      )
      .sort(
        (a, b) =>
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      );

    /*
     * Remove duplicate timestamps.
     */
    const uniqueData: Row[] = [];

    const seen = new Set<number>();

    for (const row of sortedData) {
      const time = Number(toChartTime(row.timestamp));

      if (seen.has(time)) continue;

      seen.add(time);
      uniqueData.push(row);
    }

    if (uniqueData.length === 0) {
      pcrSeries.setData([]);
      priceSeries.setData([]);
      return;
    }

    // 1  minute aggregation
    // N-minute aggregation
    const chartData =
      timeframe === "default"
        ? uniqueData
        : aggregateToMinutes(uniqueData, TIMEFRAME_MINUTES[timeframe]);

    dataRef.current = chartData;

    if (chartData.length === 0) {
      pcrSeries.setData([]);
      priceSeries.setData([]);
      return;
    }

    /*
     * ---------------------------------------------------------
     * SAVE CURRENT VIEW
     * ---------------------------------------------------------
     */
    const oldRange = timeScale.getVisibleLogicalRange();

    let followLatest = true;

    if (oldRange) {
      const oldDataCount = pcrSeries.data().length;

      /*
       * Only automatically follow the latest point if
       * the user is already near the right edge.
       */
      followLatest = oldRange.to >= oldDataCount - 5;
    }

    /*
     * ---------------------------------------------------------
     * PREPARE NEW DATA
     * ---------------------------------------------------------
     */
    // const pcrData = uniqueData.map((row) => ({
    //   time: toChartTime(row.timestamp),
    //   value: Number(row.pcr),
    // }));

    // const priceData = uniqueData.map((row) => ({
    //   time: toChartTime(row.timestamp),
    //   value: Number(row.futuresLTP),
    // }));

    // // to show bullish bearish signal as per movement of pcr and price
    // const signalMarkers: SeriesMarker<UTCTimestamp>[] = [];

    // for (let i = 1; i < uniqueData.length; i++) {
    //   const previous = uniqueData[i - 1];
    //   const current = uniqueData[i];

    //   const pcrIncreasing = current.pcr > previous.pcr;
    //   const pcrDecreasing = current.pcr < previous.pcr;

    //   const priceIncreasing = current.futuresLTP > previous.futuresLTP;

    //   const priceDecreasing = current.futuresLTP < previous.futuresLTP;

    //   let signal: "bullish" | "bearish" | null = null;

    //   // PCR ↑ + Price ↑ = Bullish
    //   if (pcrIncreasing && priceIncreasing) {
    //     signal = "bullish";
    //   }

    //   // PCR ↓ + Price ↓ = Bearish
    //   else if (pcrDecreasing && priceDecreasing) {
    //     signal = "bearish";
    //   }

    //   // PCR ↓ + Price ↑ = Bullish
    //   else if (pcrDecreasing && priceIncreasing) {
    //     signal = "bullish";
    //   }

    //   // PCR ↑ + Price ↓ = Bearish
    //   else if (pcrIncreasing && priceDecreasing) {
    //     signal = "bearish";
    //   }

    //   if (signal) {
    //     signalMarkers.push({
    //       time: toChartTime(current.timestamp),
    //       position: signal === "bullish" ? "belowBar" : "aboveBar",
    //       color: signal === "bullish" ? "#22c55e" : "#ef4444",
    //       shape: signal === "bullish" ? "arrowUp" : "arrowDown",
    //       text: signal === "bullish" ? "U" : "D",
    //       // text: signal === "bullish" ? "" : "",
    //     });
    //   }
    // }

    // /*
    //  * ---------------------------------------------------------
    //  * IMPORTANT:
    //  *
    //  * Your API returns the complete history every 10 seconds.
    //  *
    //  * Therefore setData() is safer here than update().
    //  * ---------------------------------------------------------
    //  */
    // pcrSeries.setData(pcrData);
    // priceSeries.setData(priceData);
    // markersRef.current?.setMarkers(signalMarkers);
    // // signal maker
    // const markers = createSeriesMarkers(priceSeries, signalMarkers);

    /*
     * ---------------------------------------------------------
     * PREPARE PCR + FUTURES DATA
     *
     * PCR line color:
     *   GREEN = Bullish
     *   RED   = Bearish
     *
     * No arrows / BULL / BEAR markers are used.
     * ---------------------------------------------------------
     */

    let previousTrend: "bullish" | "bearish" = "bullish";

    // const pcrData = uniqueData.map((row, index) => {
    // // for default data of chart as per database
    const pcrData = chartData.map((row, index) => {
      // changed to chart data for 1 min
      let trend = previousTrend;

      if (index > 0) {
        // const previous = uniqueData[index - 1];
        // const current = uniqueData[index];

        const previous = chartData[index - 1];
        const current = chartData[index];

        const pcrIncreasing = current.pcr > previous.pcr;
        const pcrDecreasing = current.pcr < previous.pcr;

        const priceIncreasing = current.futuresLTP > previous.futuresLTP;

        const priceDecreasing = current.futuresLTP < previous.futuresLTP;

        /*
         * PCR ↑ + Price ↑ = Bullish
         * PCR ↓ + Price ↓ = Bearish
         * PCR ↓ + Price ↑ = Bullish
         * PCR ↑ + Price ↓ = Bearish
         */

        if (
          (pcrIncreasing && priceIncreasing) ||
          (pcrDecreasing && priceIncreasing)
        ) {
          trend = "bullish";
        } else if (
          (pcrIncreasing && priceDecreasing) ||
          (pcrDecreasing && priceDecreasing)
        ) {
          trend = "bearish";
        }

        previousTrend = trend;
      }

      return {
        time: toChartTime(row.timestamp),
        value: Number(row.pcr),

        // Color the PCR line itself
        color: trend === "bullish" ? "#22c55e" : "#ef4444",
      };
    });

    // future maping
    // const priceData = uniqueData.map((row) => ({
    const priceData = chartData.map((row) => ({
      time: toChartTime(row.timestamp),
      value: Number(row.futuresLTP),
    }));

    /*
     * No signal markers.
     */
    // markersRef.current = null;

    pcrSeries.setData(pcrData);
    priceSeries.setData(priceData);

    /*
     * ---------------------------------------------------------
     * FIRST LOAD
     * ---------------------------------------------------------
     */
    if (!oldRange) {
      timeScale.fitContent();
      return;
    }

    /*
     * ---------------------------------------------------------
     * USER WAS FOLLOWING LIVE DATA
     * ---------------------------------------------------------
     */
    if (followLatest) {
      timeScale.scrollToRealTime();
      return;
    }

    /*
     * ---------------------------------------------------------
     * USER WAS LOOKING AT HISTORICAL DATA
     *
     * Keep their current zoom/pan position.
     * ---------------------------------------------------------
     */
    // const maxIndex = uniqueData.length - 1;
    const maxIndex = chartData.length - 1;

    const from = Math.max(0, Math.min(oldRange.from, maxIndex));

    const to = Math.max(from + 1, Math.min(oldRange.to, maxIndex));

    timeScale.setVisibleLogicalRange({
      from,
      to,
    });
  }, [data, timeframe]);

  /*
   * ---------------------------------------------------------
   * BUTTON CONTROLS
   * ---------------------------------------------------------
   */
  const zoomIn = () => {
    const chart = chartRef.current;
    if (!chart) return;

    const range = chart.timeScale().getVisibleLogicalRange();

    if (!range) return;

    const center = (range.from + range.to) / 2;
    const half = (range.to - range.from) / 2;

    const newHalf = Math.max(5, half * 0.7);

    chart.timeScale().setVisibleLogicalRange({
      from: center - newHalf,
      to: center + newHalf,
    });
  };

  const zoomOut = () => {
    const chart = chartRef.current;
    if (!chart) return;

    const range = chart.timeScale().getVisibleLogicalRange();

    if (!range) return;

    const center = (range.from + range.to) / 2;
    const half = (range.to - range.from) / 2;

    const newHalf = Math.min(Math.max(data.length, 20), half * 1.4);

    chart.timeScale().setVisibleLogicalRange({
      from: center - newHalf,
      to: center + newHalf,
    });
  };

  const resetZoom = () => {
    chartRef.current?.timeScale().fitContent();
  };

  // to update show last data with 1 minute data if zoom options selected like 30 60 120
  function getDisplayData(): Row[] {
    if (timeframe === "default") return data;

    return aggregateToMinutes(data, TIMEFRAME_MINUTES[timeframe]);
  }

  const showLast = (bars: number) => {
    const chart = chartRef.current;
    if (!chart) return;

    // const total = data.length;
    const total = getDisplayData().length;

    if (total === 0) return;

    const from = Math.max(0, total - bars);

    chart.timeScale().setVisibleLogicalRange({
      from,
      to: total + 2,
    });
  };

  /*
   * ---------------------------------------------------------
   * RENDER
   * ---------------------------------------------------------
   */
  return (
    <div className="w-full">
      {/* TOOLBAR */}
      <button
        type="button"
        onClick={() => setTimeframe("default")}
        className={`px-3 py-1.5 rounded-md border text-xs font-mono ${
          timeframe === "default"
            ? "bg-cyan-600 border-cyan-500 text-white"
            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
        }`}
      >
        Raw
      </button>

      <button
        type="button"
        onClick={() => setTimeframe("1m")}
        className={`px-3 py-1.5 rounded-md border text-xs font-mono ${
          timeframe === "1m"
            ? "bg-cyan-600 border-cyan-500 text-white"
            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
        }`}
      >
        1 Minute
      </button>
      <button
        type="button"
        onClick={() => setTimeframe("3m")}
        className={`px-3 py-1.5 rounded-md border text-xs font-mono ${
          timeframe === "3m"
            ? "bg-cyan-600 border-cyan-500 text-white"
            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
        }`}
      >
        3 Minute
      </button>
      {/* existing zoom controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={zoomIn}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-mono"
            title="Zoom in"
          >
            +
          </button>

          <button
            type="button"
            onClick={zoomOut}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-mono"
            title="Zoom out"
          >
            −
          </button>

          <button
            type="button"
            onClick={resetZoom}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-mono"
            title="Reset zoom"
          >
            Reset
          </button>

          <button
            type="button"
            onClick={() => showLast(30)}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-xs font-mono"
          >
            30
          </button>

          <button
            type="button"
            onClick={() => showLast(60)}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-xs font-mono"
          >
            60
          </button>

          <button
            type="button"
            onClick={() => showLast(120)}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-xs font-mono"
          >
            120
          </button>

          <button
            type="button"
            onClick={() => showLast(data.length)}
            className="px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-xs font-mono"
          >
            ALL
          </button>
        </div>

        <div className="flex items-center gap-4 text-[10px] font-mono">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-500" />
            <span>PCR</span>
          </div>

          <div className="flex items-center gap-1.5 text-indigo-400">
            <span className="w-2 h-2 rounded-full bg-indigo-400" />
            Futures
          </div>
        </div>
      </div>

      {/* CHART */}
      <div
        ref={containerRef}
        className="relative w-full h-[420px] min-h-[320px] overflow-hidden rounded-lg"
      >
        {/* CUSTOM TOOLTIP */}
        {tooltip.visible && (
          <div
            className="pointer-events-none absolute z-50 w-[235px] rounded-lg bg-transparent shadow-none backdrop-blur-none px-3 py-2.5 text-[11px] font-mono"
            style={{
              left: tooltip.x,
              top: tooltip.y,
            }}
          >
            <div className="text-slate-400 border-b border-slate-800 pb-1.5 mb-2">
              {formatIndiaTime(tooltip.timestamp)}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between gap-4">
                <span className="text-cyan-400">PCR</span>

                <span className="text-white font-bold">
                  {tooltip.pcr?.toFixed(4)}
                </span>
              </div>

              <div className="flex justify-between gap-4 border-t border-slate-800 pt-1.5 mt-1.5">
                <span className="text-slate-400">Trend</span>

                <span
                  className={`font-bold ${
                    tooltip.trend === "bullish"
                      ? "text-green-400"
                      : "text-red-400"
                  }`}
                >
                  {tooltip.trend === "bullish" ? "🟢 BULLISH" : "🔴 BEARISH"}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-indigo-400">Futures</span>

                <span className="text-white font-bold">
                  {tooltip.futuresLTP?.toFixed(2)}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">Call OI</span>

                <span className="text-slate-200">
                  {tooltip.totalCallOI?.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">Put OI</span>

                <span className="text-slate-200">
                  {tooltip.totalPutOI?.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">Max Pain</span>

                <span className="text-slate-200">
                  {tooltip.maxPainStrike?.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* HELP TEXT */}
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-slate-600 font-mono">
        <span>Scroll = zoom · Drag = pan · Double-click = reset</span>

        {/* <span>{data.length} samples</span> */}
        <span>
          {timeframe === "default"
            ? `${data.length} raw samples`
            : `${aggregateToMinutes(data, TIMEFRAME_MINUTES[timeframe]).length} ${TIMEFRAME_MINUTES[timeframe]}-minute samples`}
        </span>
      </div>
    </div>
  );
}

/*
 * ---------------------------------------------------------
 * FIND NEAREST PCR SNAPSHOT
 * ---------------------------------------------------------
 */
function findNearestRow(rows: Row[], timestampSeconds: number): Row | null {
  if (!rows.length) return null;

  let nearest = rows[0];

  let smallestDifference = Math.abs(
    toChartTime(rows[0].timestamp) - timestampSeconds,
  );

  for (let i = 1; i < rows.length; i++) {
    const difference = Math.abs(
      toChartTime(rows[i].timestamp) - timestampSeconds,
    );

    if (difference < smallestDifference) {
      smallestDifference = difference;
      nearest = rows[i];
    }
  }

  return nearest;
}

// "use client";

// import { useMemo } from "react";

// interface Row {
//   timestamp: string;
//   pcr: number;
//   futuresLTP: number;
// }

// export default function PcrHistoryChart({ data }: { data: Row[] }) {
//   const width = 900;
//   const height = 320;
//   const padding = { top: 20, right: 60, bottom: 40, left: 60 };
//   const innerW = width - padding.left - padding.right;
//   const innerH = height - padding.top - padding.bottom;

//   const { pcrPath, pricePath, pcrTicks, priceTicks, timeLabels } =
//     useMemo(() => {
//       if (data.length === 0) {
//         return {
//           pcrPath: "",
//           pricePath: "",
//           pcrTicks: [],
//           priceTicks: [],
//           timeLabels: [],
//         };
//       }

//       const pcrValues = data.map((d) => d.pcr);
//       const priceValues = data.map((d) => d.futuresLTP);

//       const pcrMin = Math.min(...pcrValues) * 0.95;
//       const pcrMax = Math.max(...pcrValues) * 1.05 || 1;
//       const priceMin = Math.min(...priceValues) * 0.999;
//       const priceMax = Math.max(...priceValues) * 1.001 || 1;

//       const x = (i: number) =>
//         padding.left + (i / Math.max(data.length - 1, 1)) * innerW;
//       const yPcr = (v: number) =>
//         padding.top + innerH - ((v - pcrMin) / (pcrMax - pcrMin || 1)) * innerH;
//       const yPrice = (v: number) =>
//         padding.top +
//         innerH -
//         ((v - priceMin) / (priceMax - priceMin || 1)) * innerH;

//       const pcrPath = data
//         .map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${yPcr(d.pcr)}`)
//         .join(" ");
//       const pricePath = data
//         .map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${yPrice(d.futuresLTP)}`)
//         .join(" ");

//       const steps = 4;
//       const pcrTicks = Array.from({ length: steps + 1 }, (_, i) => {
//         const v = pcrMin + ((pcrMax - pcrMin) * i) / steps;
//         return { v, y: yPcr(v) };
//       });
//       const priceTicks = Array.from({ length: steps + 1 }, (_, i) => {
//         const v = priceMin + ((priceMax - priceMin) * i) / steps;
//         return { v, y: yPrice(v) };
//       });

//       const labelCount = Math.min(6, data.length);
//       const timeLabels = Array.from({ length: labelCount }, (_, i) => {
//         const idx = Math.round(
//           (i / Math.max(labelCount - 1, 1)) * (data.length - 1),
//         );
//         const t = new Date(data[idx].timestamp);
//         return {
//           x: x(idx),
//           label: t.toLocaleTimeString("en-IN", {
//             timeZone: "Asia/Kolkata",
//             hour: "2-digit",
//             minute: "2-digit",
//           }),
//         };
//       });

//       return { pcrPath, pricePath, pcrTicks, priceTicks, timeLabels };
//     }, [data, innerH, innerW, padding.left, padding.top]);

//   return (
//     <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
//       {pcrTicks.map((t, i) => (
//         <line
//           key={i}
//           x1={padding.left}
//           x2={width - padding.right}
//           y1={t.y}
//           y2={t.y}
//           stroke="#1e293b"
//           strokeWidth={1}
//         />
//       ))}

//       {/* Left axis: PCR */}
//       {pcrTicks.map((t, i) => (
//         <text
//           key={`pcr-${i}`}
//           x={padding.left - 8}
//           y={t.y + 4}
//           textAnchor="end"
//           fontSize="10"
//           fill="#22d3ee"
//           fontFamily="monospace"
//         >
//           {t.v.toFixed(2)}
//         </text>
//       ))}

//       {/* Right axis: futures / spot price */}
//       {priceTicks.map((t, i) => (
//         <text
//           key={`price-${i}`}
//           x={width - padding.right + 8}
//           y={t.y + 4}
//           textAnchor="start"
//           fontSize="10"
//           fill="#818cf8"
//           fontFamily="monospace"
//         >
//           {t.v.toFixed(0)}
//         </text>
//       ))}

//       {/* Bottom axis: time (shared by both series) */}
//       {timeLabels.map((t, i) => (
//         <text
//           key={`time-${i}`}
//           x={t.x}
//           y={height - padding.bottom + 16}
//           textAnchor="middle"
//           fontSize="10"
//           fill="#94a3b8"
//           fontFamily="monospace"
//         >
//           {t.label}
//         </text>
//       ))}

//       <path d={pcrPath} fill="none" stroke="#22d3ee" strokeWidth={2} />
//       <path
//         d={pricePath}
//         fill="none"
//         stroke="#818cf8"
//         strokeWidth={2}
//         strokeDasharray="4 2"
//       />

//       <g>
//         <circle cx={padding.left + 6} cy={12} r={4} fill="#22d3ee" />
//         <text
//           x={padding.left + 16}
//           y={16}
//           fontSize="10"
//           fill="#22d3ee"
//           fontFamily="monospace"
//         >
//           PCR (left)
//         </text>
//         <circle cx={padding.left + 110} cy={12} r={4} fill="#818cf8" />
//         <text
//           x={padding.left + 120}
//           y={16}
//           fontSize="10"
//           fill="#818cf8"
//           fontFamily="monospace"
//         >
//           Futures Price (right)
//         </text>
//       </g>
//     </svg>
//   );
// }
