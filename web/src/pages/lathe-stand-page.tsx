import type { EChartsCoreOption } from "echarts/core";
import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  useClimateMatches,
  useDemoPrograms,
  useLatheHistory,
  useLatheLatest,
  useSensorHistory,
  useSensorLatest,
} from "@/api/queries";
import { CsvButton } from "@/components/csv-button";
import { EChart } from "@/components/e-chart";
import { ShareBars } from "@/components/share-bars";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Progress } from "@/components/ui/progress";
import { RangeTabs } from "@/components/ui/range-tabs";
import { formatDateTime, formatDuration, formatNumber, isStale } from "@/lib/format";
import { isRangeKey, type RangeKey, rangeLabel } from "@/lib/range";
import { groupSensors } from "@/lib/sensors";
import { programTone } from "@/lib/status";
import { cn } from "@/lib/utils";

const CHART_COLORS = ["#22d3ee", "#fbbf24", "#a78bfa", "#34d399", "#fb7185"];

function lineOption(
  series: Array<{ name: string; data: Array<[number, number]> }>,
  yName: string,
  range: RangeKey,
): EChartsCoreOption {
  return {
    backgroundColor: "transparent",
    color: CHART_COLORS,
    animationDuration: 250,
    grid: { left: 52, right: 16, top: 36, bottom: 52 },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#0d141c",
      borderColor: "#1d2a38",
      textStyle: { color: "#e6edf5", fontSize: 12 },
    },
    legend: {
      top: 0,
      textStyle: { color: "#9fb0c3", fontSize: 11 },
      itemWidth: 10,
      itemHeight: 10,
    },
    xAxis: {
      type: "time",
      axisLabel: {
        color: "#7d8fa3",
        hideOverlap: true,
        formatter: (value: number) => {
          const date = new Date(value);
          const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
          if (range === "24h") {
            return `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")} ${time}`;
          }
          return time;
        },
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      name: yName,
      nameTextStyle: { color: "#7d8fa3", fontSize: 10 },
      axisLabel: { color: "#7d8fa3" },
      splitLine: { lineStyle: { color: "rgba(148, 163, 184, 0.09)" } },
    },
    dataZoom: [{ type: "inside" }, { type: "slider", height: 16, bottom: 8 }],
    series: series.map((item) => ({
      name: item.name,
      type: "line",
      data: item.data,
      showSymbol: false,
      sampling: "lttb",
      lineStyle: { width: 1.6 },
    })),
  };
}

export function LatheStandPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRange = searchParams.get("range");
  const range: RangeKey = isRangeKey(rawRange) ? rawRange : "24h";
  const latest = useLatheLatest();
  const sensors = useSensorLatest();
  const xHistory = useLatheHistory("x", range);
  const zHistory = useLatheHistory("z", range);
  const latheClimate = useSensorHistory("demo_lathe", range);
  const demoClimate = useSensorHistory("demodata", range);
  const programs = useDemoPrograms(range);
  const matches = useClimateMatches(range);

  const points = latest.data ?? [];
  const signal = (name: (typeof points)[number]["signal"]) =>
    points.find((point) => point.signal === name);
  const x = signal("x");
  const z = signal("z");
  const program = signal("program");
  const percent = signal("program_percent");
  const newest = points
    .map((point) => point.received_at)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const offline = !newest || isStale(newest);
  const climate = groupSensors((sensors.data ?? []).filter((item) => item.source !== "stand"));

  const axisOption = useMemo(
    () =>
      lineOption(
        [
          {
            name: "X",
            data: (xHistory.data?.items ?? []).flatMap((item) =>
              item.value_num === null || item.value_num === undefined
                ? []
                : [[Date.parse(item.received_at), item.value_num] as [number, number]],
            ),
          },
          {
            name: "Z",
            data: (zHistory.data?.items ?? []).flatMap((item) =>
              item.value_num === null || item.value_num === undefined
                ? []
                : [[Date.parse(item.received_at), item.value_num] as [number, number]],
            ),
          },
        ],
        "мм",
        range,
      ),
    [xHistory.data, zHistory.data, range],
  );

  const climateOption = useMemo(() => {
    const series = [
      {
        name: "Токарный · температура",
        source: "demo_lathe",
        metric: "temp",
        data: latheClimate.data,
      },
      {
        name: "Токарный · влажность",
        source: "demo_lathe",
        metric: "humidity",
        data: latheClimate.data,
      },
      {
        name: "Демо-датчик · температура",
        source: "demodata",
        metric: "temp",
        data: demoClimate.data,
      },
      {
        name: "Демо-датчик · влажность",
        source: "demodata",
        metric: "humidity",
        data: demoClimate.data,
      },
    ];
    return lineOption(
      series.map((item) => ({
        name: item.name,
        data: (item.data?.items ?? [])
          .filter((point) => point.metric === item.metric)
          .map((point) => [Date.parse(point.received_at), point.value] as [number, number]),
      })),
      "",
      range,
    );
  }, [latheClimate.data, demoClimate.data, range]);

  const csvRows = [
    ["секция", "время", "сигнал", "значение", "текст"],
    ...points.map((point) => [
      "сейчас",
      point.received_at,
      point.signal,
      point.value_num === null || point.value_num === undefined ? "" : String(point.value_num),
      point.value_text,
    ]),
    ...(programs.data?.items ?? []).map((item) => [
      "программа",
      "",
      item.label,
      String(item.percent),
      formatDuration(item.seconds),
    ]),
    ...(matches.data?.items ?? []).map((item) => [
      "температура=влажность",
      item.received_at,
      "",
      String(item.value),
      "",
    ]),
  ];

  const setRange = (next: RangeKey) => {
    const params = new URLSearchParams(searchParams);
    params.set("range", next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div>
      <Link
        to="/"
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted transition hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Обзор
      </Link>
      <PageHeader
        eyebrow="Стенд 1"
        title="Демо-токарный"
        description="Оси, программа и климат из MQTT-топиков demodata, cncmqtt и cnc/lathe. Это один стенд, не набор отдельных графиков."
        actions={
          <>
            <Link
              to={`/history?view=lathe&range=${range}`}
              className="rounded-lg border border-border bg-panel px-2.5 py-1.5 text-xs text-muted hover:text-foreground"
            >
              История
            </Link>
            <CsvButton filename={`demo-lathe-${range}.csv`} rows={csvRows} />
            <RangeTabs value={range} onChange={setRange} />
          </>
        }
      />

      <div className="space-y-4">
        <Panel className="p-4">
          <PanelHeader
            title="Сейчас"
            description={newest ? formatDateTime(newest) : "сигналов ещё нет"}
            action={
              <Badge tone={offline ? "danger" : "ok"} dot>
                {offline ? "offline" : "online"}
              </Badge>
            }
          />
          {latest.error ? (
            <ErrorState error={latest.error} onRetry={() => latest.refetch()} className="mt-4" />
          ) : (
            <>
              <div className="mt-4 grid gap-3 md:grid-cols-4">
                <Metric label="X, мм" value={formatNumber(x?.value_num, 3)} />
                <Metric label="Z, мм" value={formatNumber(z?.value_num, 3)} />
                <div className="rounded-xl border border-border/60 bg-black/20 p-3 md:col-span-2">
                  <div className="flex items-baseline justify-between">
                    <p className="text-[10px] uppercase tracking-wider text-muted">Программа</p>
                    <span className="font-mono text-xs">
                      {percent?.value_num !== null && percent?.value_num !== undefined
                        ? `${formatNumber(percent.value_num, 0)}%`
                        : "—"}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-sm">{program?.value_text || "—"}</p>
                  <Progress
                    value={percent?.value_num ?? 0}
                    tone={programTone(percent?.value_num)}
                    className="mt-2"
                    barClassName={cn((percent?.value_num ?? 0) > 0 && "bg-violet-400")}
                  />
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {climate.map((group) => (
                  <div
                    key={group.key}
                    className="rounded-lg border border-border/60 bg-black/20 px-3 py-2 text-sm"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-muted">
                      {group.label}
                    </div>
                    <div className="mt-1 font-mono">
                      {group.temp ? `${formatNumber(group.temp.value, 1)} °C` : "температура —"}
                      {" · "}
                      {group.humidity
                        ? `${formatNumber(group.humidity.value, 1)} %`
                        : "влажность —"}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Panel>

        <Panel className="p-4">
          <PanelHeader title="Оси X и Z" description={rangeLabel(range)} />
          <div className="mt-4">
            {xHistory.error || zHistory.error ? (
              <ErrorState
                error={xHistory.error || zHistory.error}
                onRetry={() => {
                  void xHistory.refetch();
                  void zHistory.refetch();
                }}
              />
            ) : (xHistory.data?.items.length ?? 0) + (zHistory.data?.items.length ?? 0) === 0 ? (
              <EmptyState
                title="Истории осей нет"
                description="За период сигналов X и Z не было."
              />
            ) : (
              <EChart option={axisOption} height={320} ariaLabel="График осей демо-токарного" />
            )}
          </div>
        </Panel>

        <Panel className="p-4">
          <PanelHeader title="Температура и влажность" description={rangeLabel(range)} />
          <div className="mt-4">
            <EChart option={climateOption} height={320} ariaLabel="Климат демо-токарного" />
          </div>
        </Panel>

        <div className="grid gap-4 xl:grid-cols-3">
          <Panel className="p-4 xl:col-span-2">
            <PanelHeader
              title="Программы"
              description={`доли за ${rangeLabel(range)}`}
              action={
                programs.data?.longest ? (
                  <span className="text-[11px] text-muted">
                    самая длинная {formatDuration(programs.data.longest.seconds)}
                  </span>
                ) : null
              }
            />
            <div className="mt-4">
              {programs.data ? (
                <ShareBars items={programs.data.items} emptyText="Программ за период нет" />
              ) : null}
              {programs.data?.longest ? (
                <p className="mt-3 text-xs text-muted">
                  {programs.data.longest.label}: {formatDateTime(programs.data.longest.started_at)}{" "}
                  — {formatDateTime(programs.data.longest.ended_at)}
                </p>
              ) : null}
            </div>
          </Panel>
          <Panel className="p-4">
            <PanelHeader
              title="Температура = влажность"
              description="окно ±2 секунды"
              action={<Badge tone="violet">{matches.data?.items.length ?? 0}</Badge>}
            />
            <ul className="mt-4 max-h-64 space-y-1.5 overflow-auto">
              {(matches.data?.items ?? [])
                .slice(-12)
                .reverse()
                .map((item) => (
                  <li
                    key={`${item.received_at}-${item.value}`}
                    className="flex justify-between rounded-lg border border-border/60 bg-black/20 px-2.5 py-2 text-xs"
                  >
                    <span className="text-muted">{formatDateTime(item.received_at)}</span>
                    <span className="font-mono text-violet-300">{formatNumber(item.value, 2)}</span>
                  </li>
                ))}
            </ul>
          </Panel>
        </div>

        <p className="text-xs text-muted">
          Топики стенда: demodata/temp, demodata/hump, cncmqtt/temp, cncmqtt/hump, cnc/lathe/x,
          cnc/lathe/z, cnc/lathe/program, cnc/lathe/programpercent. Датчики sensor/t3 и sensor/h3
          остаются у стенда 3, sensor/t5 и sensor/h5 — у стенда 5.
        </p>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-black/20 p-3">
      <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular">{value}</p>
    </div>
  );
}
