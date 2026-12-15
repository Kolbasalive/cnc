import { Activity, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import type { LathePoint, SensorPoint } from "@/api/queries";
import { RelativeTime } from "@/components/relative-time";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { Progress } from "@/components/ui/progress";
import { formatNumber } from "@/lib/format";
import { groupSensors } from "@/lib/sensors";
import { programTone } from "@/lib/status";
import { cn } from "@/lib/utils";

function findSignal(points: LathePoint[], signal: LathePoint["signal"]): LathePoint | undefined {
  return points.find((point) => point.signal === signal);
}

export function LatheStandCard({
  points,
  sensors,
}: {
  points: LathePoint[];
  sensors: SensorPoint[];
}) {
  const x = findSignal(points, "x");
  const z = findSignal(points, "z");
  const program = findSignal(points, "program");
  const percentPoint = findSignal(points, "program_percent");
  const percent = percentPoint?.value_num ?? 0;
  const climate = groupSensors(sensors.filter((sensor) => sensor.source !== "stand"));
  const stamps = [
    ...points.map((point) => point.received_at),
    ...climate.flatMap((group) => [group.temp?.received_at, group.humidity?.received_at]),
  ].filter((value): value is string => Boolean(value));
  const updatedAt = stamps.sort((a, b) => Date.parse(b) - Date.parse(a))[0];

  return (
    <Link
      to="/stands/lathe"
      className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:col-span-1"
    >
      <Panel className="relative h-full overflow-hidden p-4 transition duration-200 group-hover:border-violet-300/40">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-violet-400/70 via-border/40 to-transparent" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted">Стенд 1</p>
            <div className="mt-1 flex items-center gap-2">
              <Activity className="h-4 w-4 text-violet-300" />
              <h2 className="text-sm font-medium text-foreground">Демо-токарный</h2>
            </div>
          </div>
          {updatedAt ? <RelativeTime value={updatedAt} className="text-[11px] text-muted" /> : null}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {[
            ["X", x],
            ["Z", z],
          ].map(([label, point]) => {
            const signal = point as LathePoint | undefined;
            return (
              <div
                key={String(label)}
                className="rounded-lg border border-border/60 bg-black/20 px-3 py-2"
              >
                <div className="text-[10px] uppercase tracking-wider text-muted">
                  {String(label)}
                </div>
                <div className="font-mono text-xl font-semibold tabular text-foreground">
                  {signal?.value_num !== null && signal?.value_num !== undefined
                    ? formatNumber(signal.value_num, 3)
                    : "—"}
                  <span className="ml-1 text-[10px] font-normal text-muted">мм</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[10px] uppercase tracking-wider text-muted">Программа</span>
            <span className="font-mono text-xs text-foreground">
              {percentPoint?.value_num !== null && percentPoint?.value_num !== undefined
                ? `${formatNumber(percentPoint.value_num, 0)}%`
                : "—"}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-sm text-foreground">
            {program?.value_text || "—"}
          </p>
          <Progress
            value={percent}
            tone={programTone(percent)}
            className="mt-2"
            barClassName={cn(percent > 0 && "bg-violet-400")}
          />
        </div>

        {climate.length > 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {climate.map((group) => (
              <div
                key={group.key}
                className="rounded-lg border border-border/60 bg-black/20 px-2.5 py-2 text-[11px]"
              >
                <div className="text-muted">{group.label}</div>
                <div className="mt-1 font-mono text-foreground">
                  {group.temp ? `${formatNumber(group.temp.value, 1)}°` : "—"}
                  {" · "}
                  {group.humidity ? `${formatNumber(group.humidity.value, 1)}%` : "—"}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            MQTT этого стенда
          </span>
          <Badge tone="violet">открыть</Badge>
        </div>
      </Panel>
    </Link>
  );
}
