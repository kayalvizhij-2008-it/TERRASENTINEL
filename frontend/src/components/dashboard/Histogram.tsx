import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HistogramBin } from "../../lib/types";

interface HistogramProps {
  bins: HistogramBin[];
  color: string;
  height?: number;
}

export default function Histogram({ bins, color, height = 150 }: HistogramProps) {
  if (!bins || bins.length === 0) {
    return (
      <div className="grid h-[150px] place-items-center border border-dashed border-mist/15">
        <p className="mono text-[9px] text-mist/40">no distribution available</p>
      </div>
    );
  }

  const data = bins.map((bin) => ({
    ...bin,
    label: ((bin.bin_start + bin.bin_end) / 2).toFixed(2),
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 2, bottom: 0, left: 2 }} barCategoryGap={1}>
        <XAxis
          dataKey="label"
          interval={3}
          tick={{ fill: "#b6b8d1", fontSize: 8, fontFamily: "JetBrains Mono" }}
          axisLine={{ stroke: "rgba(182,184,209,0.15)" }}
          tickLine={false}
        />
        <YAxis hide />
        <Tooltip
          cursor={{ fill: "rgba(182,184,209,0.06)" }}
          contentStyle={{
            background: "#080e1c",
            border: "1px solid rgba(182,184,209,0.2)",
            borderRadius: 0,
            fontSize: 10,
            fontFamily: "JetBrains Mono",
            color: "#f3f0e8",
          }}
          formatter={(value) => [`${Number(value).toLocaleString()} px`, "pixels"]}
          labelFormatter={(label) => `index ${String(label)}`}
        />
        <Bar dataKey="count" radius={[1, 1, 0, 0]}>
          {data.map((bin) => (
            <Cell key={bin.bin_start} fill={bin.bin_start < 0 ? "#2f6fa8" : color} fillOpacity={0.85} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
