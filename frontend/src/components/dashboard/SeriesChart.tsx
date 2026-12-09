import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SeriesPoint } from "../../lib/types";
import { monthLabel } from "../../lib/format";

interface SeriesChartProps {
  points: SeriesPoint[];
  color: string;
  height?: number;
}

export default function SeriesChart({ points, color, height = 240 }: SeriesChartProps) {
  const data = points.map((point) => ({
    ...point,
    axis: monthLabel(point.month),
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
        <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
        <XAxis
          dataKey="axis"
          tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
          axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
          tickLine={false}
        />
        <YAxis
          domain={["dataMin - 0.05", "dataMax + 0.05"]}
          tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
          axisLine={false}
          tickLine={false}
          width={52}
        />
        <Tooltip
          contentStyle={{
            background: "#080e1c",
            border: "1px solid rgba(182,184,209,0.2)",
            borderRadius: 0,
            fontSize: 10,
            fontFamily: "JetBrains Mono",
            color: "#f3f0e8",
          }}
          formatter={(value) => [Number(value).toFixed(3), "mean"]}
          labelFormatter={(label) => String(label)}
        />
        <Line
          type="monotone"
          dataKey="value"
          stroke={color}
          strokeWidth={1.8}
          dot={{ r: 2.5, fill: "#080e1c", stroke: color, strokeWidth: 1.5 }}
          activeDot={{ r: 5, fill: color }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
