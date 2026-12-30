import { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip
);

export function AllocationDoughnutChart({
  allocated,
  unassigned,
}: {
  allocated: number;
  unassigned: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'doughnut',
      data: {
        labels: ['Allocated', 'Unassigned'],
        datasets: [
          {
            data: [allocated, Math.max(0, unassigned)],
            backgroundColor: ['#1D4ED8', '#CBD5E1'],
            borderWidth: 0,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.raw} students`,
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [allocated, unassigned]);

  const total = allocated + unassigned;
  const pct = total > 0 ? Math.round((allocated / total) * 100) : 0;

  return (
    <div className="relative h-44 w-44 mx-auto">
      <canvas ref={canvasRef} aria-label="Allocation overview doughnut chart" />
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-2xl font-bold font-display text-slate-900 tabular-nums">{pct}%</span>
        <span className="text-xs text-slate-500">Allocated</span>
      </div>
    </div>
  );
}

export function OccupancyTrendChart({
  trend,
}: {
  trend: Array<{ label: string; occupied: number; available: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: trend.map((t) => t.label),
        datasets: [
          {
            label: 'Occupied Beds',
            data: trend.map((t) => t.occupied),
            borderColor: '#1D4ED8',
            backgroundColor: 'rgba(29, 78, 216, 0.08)',
            borderWidth: 2,
            tension: 0.35,
            fill: true,
            pointRadius: 3,
            pointBackgroundColor: '#1D4ED8',
          },
          {
            label: 'Available Beds',
            data: trend.map((t) => t.available),
            borderColor: '#16A34A',
            backgroundColor: 'transparent',
            borderWidth: 2,
            borderDash: [5, 4],
            tension: 0.35,
            pointRadius: 3,
            pointBackgroundColor: '#16A34A',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              font: { size: 12, family: 'DM Sans, sans-serif' },
              color: '#475569',
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: '#64748B', font: { size: 11 } },
            grid: { color: '#F1F5F9' },
          },
          x: {
            ticks: { color: '#64748B', font: { size: 11 } },
            grid: { display: false },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [trend]);

  return (
    <div className="h-52 w-full">
      <canvas ref={canvasRef} aria-label="Room usage trend line chart" />
    </div>
  );
}

export function StackedBarChart({
  labels,
  occupied,
  available,
  ariaLabel,
}: {
  labels: string[];
  occupied: number[];
  available: number[];
  ariaLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Occupied Beds',
            data: occupied,
            backgroundColor: '#1D4ED8',
            borderRadius: 4,
          },
          {
            label: 'Available Beds',
            data: available,
            backgroundColor: '#10B981',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 10, boxHeight: 10, font: { size: 12 }, color: '#475569' },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: '#475569' } },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { precision: 0, color: '#64748B' },
            grid: { color: '#F1F5F9' },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [labels, occupied, available]);

  return (
    <div className="h-60 w-full">
      <canvas ref={canvasRef} aria-label={ariaLabel} />
    </div>
  );
}

export function AlgorithmComparisonBarChart({
  algorithms,
  penalties,
  nodes,
}: {
  algorithms: string[];
  penalties: number[];
  nodes: number[];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: algorithms,
        datasets: [
          {
            label: 'Total Penalty (lower is better)',
            data: penalties,
            backgroundColor: '#0F1E3A',
            borderRadius: 5,
            yAxisID: 'y',
          },
          {
            label: 'Nodes Expanded',
            data: nodes,
            backgroundColor: '#3B82F6',
            borderRadius: 5,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 10, boxHeight: 10, font: { size: 12 }, color: '#475569' },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#0F172A', font: { weight: 'bold' } } },
          y: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            title: { display: true, text: 'Penalty', color: '#475569', font: { size: 11 } },
            ticks: { precision: 0, color: '#475569' },
            grid: { color: '#F1F5F9' },
          },
          y1: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            title: { display: true, text: 'Nodes', color: '#3B82F6', font: { size: 11 } },
            ticks: { precision: 0, color: '#3B82F6' },
            grid: { drawOnChartArea: false },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [algorithms, penalties, nodes]);

  return (
    <div className="h-64 w-full">
      <canvas ref={canvasRef} aria-label="AI search algorithms comparison bar chart" />
    </div>
  );
}
