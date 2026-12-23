"use client";

import { useId, useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  Area,
  Line,
} from "recharts";
import type { BodyMetricChartPoint, BodyMetricKey } from "@/lib/body-metrics-types";
import { BODY_METRIC_FIELDS } from "@/lib/body-metrics-types";
import { filterChartPointsForMetrics } from "@/lib/body-composition-from-sessions";
import { useI18n } from "@/lib/i18n";

const CHART_COLORS = ["hsl(var(--primary))", "hsl(var(--chart-2))"];

function formatTooltipValue(value: unknown, unit: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (unit === "%") return `${n}%`;
  if (unit === "cm") return `${n} cm`;
  if (unit === "score" || unit === "index") return String(n);
  return `${n} kg`;
}

export function BodyMetricsTrendChart({
  data,
  primaryMetric,
  secondaryMetric,
  emptyLabel,
  chartClassName = "h-[min(36vh,280px)] w-full min-w-0 min-h-[180px] sm:min-h-[220px] sm:h-[280px]",
}: {
  data: BodyMetricChartPoint[];
  primaryMetric: BodyMetricKey;
  secondaryMetric?: BodyMetricKey | null;
  emptyLabel: string;
  chartClassName?: string;
}) {
  const { t } = useI18n();
  const gradSafeId = `bmgrad-${useId().replace(/:/g, "")}`;

  const metrics = useMemo(() => {
    const keys = [primaryMetric, secondaryMetric].filter(Boolean) as BodyMetricKey[];
    return keys;
  }, [primaryMetric, secondaryMetric]);

  const filteredData = useMemo(
    () => filterChartPointsForMetrics(data, metrics),
    [data, metrics]
  );

  const primaryUnit = BODY_METRIC_FIELDS[primaryMetric].unit;
  const secondaryUnit = secondaryMetric ? BODY_METRIC_FIELDS[secondaryMetric].unit : null;
  const useDualAxis = secondaryMetric != null && primaryUnit !== secondaryUnit;

  if (filteredData.length === 0) {
    return (
      <div
        className={`flex items-center justify-center px-4 text-center text-sm text-muted-foreground border-2 border-dashed rounded-xl bg-muted/15 overflow-hidden ${chartClassName}`}
      >
        {emptyLabel}
      </div>
    );
  }

  const primaryLabel = t(BODY_METRIC_FIELDS[primaryMetric].labelKey);
  const secondaryLabel = secondaryMetric ? t(BODY_METRIC_FIELDS[secondaryMetric].labelKey) : null;

  return (
    <div className={`overflow-hidden ${chartClassName}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={filteredData} margin={{ top: 8, right: 8, bottom: 8, left: 4 }}>
          <defs>
            <linearGradient id={gradSafeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={CHART_COLORS[0]} stopOpacity={0.32} />
              <stop offset="95%" stopColor={CHART_COLORS[0]} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            axisLine={false}
            tickLine={false}
            {...(filteredData.length > 8
              ? { angle: -30, textAnchor: "end" as const, height: 58 }
              : { height: 30 })}
          />
          <YAxis
            yAxisId="primary"
            orientation="left"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            axisLine={false}
            tickLine={false}
            domain={["auto", "auto"]}
            width={42}
          />
          {useDualAxis && (
            <YAxis
              yAxisId="secondary"
              orientation="right"
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              axisLine={false}
              tickLine={false}
              domain={["auto", "auto"]}
              width={36}
            />
          )}
          <Tooltip
            contentStyle={{
              backgroundColor: "hsl(var(--card))",
              borderColor: "hsl(var(--border))",
              borderRadius: "0.75rem",
              color: "hsl(var(--foreground))",
              boxShadow: "0 10px 25px -5px rgb(0 0 0 / 0.14)",
              fontSize: "12px",
            }}
            labelStyle={{ marginBottom: 4, fontWeight: 600 }}
            formatter={(value, name) => {
              const key = metrics.find((k) => t(BODY_METRIC_FIELDS[k].labelKey) === String(name));
              const unit = key ? BODY_METRIC_FIELDS[key].unit : "kg";
              return [formatTooltipValue(value, unit), String(name)];
            }}
          />
          <Legend
            verticalAlign="bottom"
            align="center"
            wrapperStyle={{
              paddingTop: 14,
              display: "flex",
              justifyContent: "center",
              gap: "1.25rem",
              flexWrap: "wrap",
              fontSize: "12px",
            }}
            iconType="circle"
          />
          <Area
            yAxisId="primary"
            type="monotone"
            dataKey={primaryMetric}
            name={primaryLabel}
            stroke={CHART_COLORS[0]}
            strokeWidth={2.5}
            fill={`url(#${gradSafeId})`}
            connectNulls
            dot={{ r: 3, strokeWidth: 2, fill: "hsl(var(--card))" }}
            activeDot={{ r: 5 }}
          />
          {secondaryMetric && (
            <Line
              yAxisId={useDualAxis ? "secondary" : "primary"}
              type="monotone"
              dataKey={secondaryMetric}
              name={secondaryLabel ?? secondaryMetric}
              stroke={CHART_COLORS[1]}
              strokeWidth={2.25}
              dot={{ r: 3, fill: "hsl(var(--card))", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              connectNulls
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** @deprecated Use BodyMetricsTrendChart */
export function BodyCompositionTrendChart({
  data,
  emptyLabel,
  chartClassName,
}: {
  data: BodyMetricChartPoint[];
  emptyLabel: string;
  chartClassName?: string;
}) {
  return (
    <BodyMetricsTrendChart
      data={data}
      primaryMetric="weightKg"
      secondaryMetric="fatMassPercent"
      emptyLabel={emptyLabel}
      chartClassName={chartClassName}
    />
  );
}
