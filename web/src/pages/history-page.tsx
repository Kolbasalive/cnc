import { type ReactNode, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { type StandId, useCncHistory, useLatheHistory, useSensorHistory } from "@/api/queries";
import { CsvButton } from "@/components/csv-button";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { RangeTabs } from "@/components/ui/range-tabs";
import { formatDateTime, formatNumber } from "@/lib/format";
import { isRangeKey, type RangeKey } from "@/lib/range";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "stand-3", label: "Стенд 3" },
  { id: "stand-5", label: "Стенд 5" },
  { id: "lathe", label: "Демо-токарный" },
  { id: "climate-3", label: "Климат 3" },
  { id: "climate-5", label: "Климат 5" },
  { id: "climate-lathe", label: "Климат демо" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

function isView(value: string | null): value is ViewId {
  return VIEWS.some((item) => item.id === value);
}

export function HistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = searchParams.get("view");
  const view: ViewId = isView(rawView) ? rawView : "stand-3";
  const rawRange = searchParams.get("range");
  const range: RangeKey = isRangeKey(rawRange) ? rawRange : "24h";

  const setParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    params.set(key, value);
    setSearchParams(params, { replace: true });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Журнал"
        title="История"
        description="Снимки стендов, сигналы демо-токарного и климат читаются из базы. Сырой MQTT-журнал остаётся на своей странице."
        actions={
          <>
            <Link
              to="/mqtt"
              className="rounded-lg border border-border bg-panel px-2.5 py-1.5 text-xs text-muted hover:text-foreground"
            >
              Сырой MQTT
            </Link>
            <RangeTabs value={range} onChange={(next) => setParam("range", next)} />
          </>
        }
      />

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setParam("view", item.id)}
            className={cn(
              "shrink-0 rounded-lg border px-2.5 py-1.5 text-xs",
              item.id === view
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-border bg-panel text-muted",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {view === "stand-3" ? <StandHistory stand={3} range={range} /> : null}
      {view === "stand-5" ? <StandHistory stand={5} range={range} /> : null}
      {view === "lathe" ? <LatheHistory range={range} /> : null}
      {view === "climate-3" ? <ClimateHistory stand={3} range={range} /> : null}
      {view === "climate-5" ? <ClimateHistory stand={5} range={range} /> : null}
      {view === "climate-lathe" ? <DemoClimateHistory range={range} /> : null}
    </div>
  );
}

function StandHistory({ stand, range }: { stand: StandId; range: RangeKey }) {
  const history = useCncHistory(stand, range);
  const items = history.data?.items ?? [];
  const shown = items.slice(-400).reverse();
  const rows = useMemo(
    () => [
      ["время", "статус", "режим", "программа", "процент", "оси", "ошибки"],
      ...items.map((item) => [
        item.received_at,
        item.status,
        item.mode,
        item.program_name,
        item.program_percent === null || item.program_percent === undefined
          ? ""
          : String(item.program_percent),
        item.axes.map((axis) => `${axis.axis}=${axis.position_mm}`).join(" "),
        item.errors.map((error) => error.code || error.message).join(" "),
      ]),
    ],
    [items],
  );

  return (
    <HistoryFrame
      filename={`stand-${stand}-${range}.csv`}
      rows={rows}
      count={items.length}
      truncated={history.data?.truncated}
      loading={history.isLoading}
      error={history.error}
      onRetry={() => history.refetch()}
    >
      <EventTable
        headers={["Время", "Статус", "Режим", "Программа", "Ошибки"]}
        rows={shown.map((item) => [
          formatDateTime(item.received_at),
          item.status || "—",
          item.mode || "—",
          item.program_name || "—",
          item.errors.map((error) => error.code || error.message).join(", ") || "—",
        ])}
      />
    </HistoryFrame>
  );
}

function LatheHistory({ range }: { range: RangeKey }) {
  const x = useLatheHistory("x", range);
  const z = useLatheHistory("z", range);
  const program = useLatheHistory("program", range);
  const percent = useLatheHistory("program_percent", range);
  const items = [
    ...(x.data?.items ?? []).map((item) => ({ ...item, signal: "x" })),
    ...(z.data?.items ?? []).map((item) => ({ ...item, signal: "z" })),
    ...(program.data?.items ?? []).map((item) => ({ ...item, signal: "program" })),
    ...(percent.data?.items ?? []).map((item) => ({ ...item, signal: "program_percent" })),
  ].sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at));
  const error = x.error || z.error || program.error || percent.error;
  const rows = [
    ["время", "сигнал", "число", "текст"],
    ...items.map((item) => [
      item.received_at,
      item.signal,
      item.value_num === null || item.value_num === undefined ? "" : String(item.value_num),
      item.value_text,
    ]),
  ];

  return (
    <HistoryFrame
      filename={`lathe-${range}.csv`}
      rows={rows}
      count={items.length}
      truncated={Boolean(
        x.data?.truncated ||
          z.data?.truncated ||
          program.data?.truncated ||
          percent.data?.truncated,
      )}
      loading={x.isLoading || z.isLoading || program.isLoading || percent.isLoading}
      error={error}
      onRetry={() => {
        void x.refetch();
        void z.refetch();
        void program.refetch();
        void percent.refetch();
      }}
    >
      <EventTable
        headers={["Время", "Сигнал", "Значение"]}
        rows={items
          .slice(0, 400)
          .map((item) => [
            formatDateTime(item.received_at),
            item.signal,
            item.value_text || formatNumber(item.value_num, 3),
          ])}
      />
    </HistoryFrame>
  );
}

function ClimateHistory({ stand, range }: { stand: StandId; range: RangeKey }) {
  const history = useSensorHistory("stand", range, stand);
  const items = [...(history.data?.items ?? [])].reverse();
  const rows = [
    ["время", "метрика", "значение"],
    ...items.map((item) => [item.received_at, item.metric, String(item.value)]),
  ];
  return (
    <HistoryFrame
      filename={`climate-${stand}-${range}.csv`}
      rows={rows}
      count={items.length}
      truncated={history.data?.truncated}
      loading={history.isLoading}
      error={history.error}
      onRetry={() => history.refetch()}
    >
      <EventTable
        headers={["Время", "Метрика", "Значение"]}
        rows={items
          .slice(0, 400)
          .map((item) => [
            formatDateTime(item.received_at),
            item.metric === "temp" ? "температура" : "влажность",
            formatNumber(item.value, 2),
          ])}
      />
    </HistoryFrame>
  );
}

function DemoClimateHistory({ range }: { range: RangeKey }) {
  const lathe = useSensorHistory("demo_lathe", range);
  const demo = useSensorHistory("demodata", range);
  const items = [...(lathe.data?.items ?? []), ...(demo.data?.items ?? [])].sort(
    (a, b) => Date.parse(b.received_at) - Date.parse(a.received_at),
  );
  const rows = [
    ["время", "источник", "метрика", "значение"],
    ...items.map((item) => [item.received_at, item.source, item.metric, String(item.value)]),
  ];
  return (
    <HistoryFrame
      filename={`climate-lathe-${range}.csv`}
      rows={rows}
      count={items.length}
      truncated={Boolean(lathe.data?.truncated || demo.data?.truncated)}
      loading={lathe.isLoading || demo.isLoading}
      error={lathe.error || demo.error}
      onRetry={() => {
        void lathe.refetch();
        void demo.refetch();
      }}
    >
      <EventTable
        headers={["Время", "Источник", "Метрика", "Значение"]}
        rows={items
          .slice(0, 400)
          .map((item) => [
            formatDateTime(item.received_at),
            item.source,
            item.metric,
            formatNumber(item.value, 2),
          ])}
      />
    </HistoryFrame>
  );
}

function HistoryFrame({
  filename,
  rows,
  count,
  truncated,
  loading,
  error,
  onRetry,
  children,
}: {
  filename: string;
  rows: string[][];
  count: number;
  truncated?: boolean;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <Panel className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {loading ? "Загрузка…" : `${count} записей`}
          {truncated ? " · ряд обрезан на 5000 точках" : ""}
          {count > 400 ? " · на экране последние 400, в CSV — все загруженные" : ""}
        </p>
        <CsvButton filename={filename} rows={rows} />
      </div>
      {error ? <ErrorState error={error} onRetry={onRetry} /> : children}
    </Panel>
  );
}

function EventTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">За выбранный период записей нет.</p>;
  }
  const seen = new Map<string, number>();
  const keyed = rows.map((row) => {
    const base = row.join("|");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: count === 0 ? base : `${base}#${count}`, row };
  });
  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="sticky top-0 bg-panel">
          <tr className="border-b border-border/70 text-[10px] uppercase tracking-wider text-muted">
            {headers.map((header) => (
              <th key={header} className="px-2 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keyed.map((item) => (
            <tr key={item.key} className="border-b border-border/40">
              {headers.map((header) => (
                <td key={header} className="px-2 py-2 font-mono text-[11px]">
                  {item.row[headers.indexOf(header)]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
