import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

/**
 * Presentation-only chart wrappers. They render whatever series data is passed in.
 * NO aggregation / NO KPI math happens here — data comes from WIPMS API (PostgreSQL).
 */

export function BarSeries({ title, data, xKey, dataKey, color = '#2563eb' }: {
  title?: string;
  data: Record<string, any>[];
  xKey: string;
  dataKey: string;
  color?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      {title ? <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{title}</h3> : null}
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis dataKey={xKey} tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} />
          <Tooltip />
          <Bar dataKey={dataKey} fill={color} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineSeries({ title, data, xKey, lines }: {
  title?: string;
  data: Record<string, any>[];
  xKey: string;
  lines: { key: string; color?: string; name?: string }[];
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      {title ? <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{title}</h3> : null}
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis dataKey={xKey} tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} />
          <Tooltip />
          <Legend />
          {lines.map((l) => (
            <Line key={l.key} type="monotone" dataKey={l.key} name={l.name || l.key} stroke={l.color || '#2563eb'} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PieShare({ title, data, nameKey, valueKey, colors = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed'] }: {
  title?: string;
  data: Record<string, any>[];
  nameKey: string;
  valueKey: string;
  colors?: string[];
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      {title ? <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{title}</h3> : null}
      <ResponsiveContainer width="100%" height={240}>
        <PieChart>
          <Pie data={data} dataKey={valueKey} nameKey={nameKey} outerRadius={90} label>
            {data.map((_, i) => (
              <Cell key={i} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
