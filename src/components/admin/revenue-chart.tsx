'use client';

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '@/lib/format';

export function RevenueChart({ data }: { data: { month: string; revenue: number; orders: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
        <defs>
          <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#64E83D" stopOpacity={0.38} />
            <stop offset="100%" stopColor="#64E83D" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} />
        <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={54} tickFormatter={(value) => `$${Number(value) >= 1000 ? `${(Number(value) / 1000).toFixed(1)}k` : value}`} />
        <Tooltip contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--ink))' }} formatter={(value, name) => [name === 'revenue' ? formatMoney(Number(value), 'USD') : `${value} orders`, name === 'revenue' ? 'Collected revenue' : 'Paid orders']} />
        <Area type="monotone" dataKey="revenue" stroke="#64E83D" strokeWidth={2.4} fill="url(#revFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
