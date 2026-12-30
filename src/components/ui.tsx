import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Clock,
  Info,
  Snowflake,
  Users,
  Wind,
  X,
  XCircle,
} from 'lucide-react';
import type { RoomRecord } from '../types';

export function AppLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 4L4 12H36L20 4Z" fill="currentColor" fillOpacity="0.95" />
      <rect x="6" y="13.5" width="28" height="2.5" rx="0.5" fill="currentColor" />
      <rect x="8.5" y="17.5" width="4" height="12.5" rx="0.5" fill="currentColor" fillOpacity="0.88" />
      <rect x="18" y="17.5" width="4" height="12.5" rx="0.5" fill="currentColor" fillOpacity="0.88" />
      <rect x="27.5" y="17.5" width="4" height="12.5" rx="0.5" fill="currentColor" fillOpacity="0.88" />
      <rect x="5" y="31.5" width="30" height="3" rx="0.75" fill="currentColor" />
    </svg>
  );
}

// Accessible status text indicator (color + icon + explicit text label, never pill clutter)
export function RoomStatusText({ status }: { status: 'Full' | 'Partial' | 'Empty' }) {
  if (status === 'Full') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Full
      </span>
    );
  }
  if (status === 'Partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
      Empty
    </span>
  );
}

export function WorkflowStatusText({ status }: { status: string }) {
  switch (status) {
    case 'Approved':
    case 'Completed':
    case 'Accepted':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Pending':
    case 'Pending Admin Approval':
    case 'Interest Received':
    case 'Matched':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
          {status}
        </span>
      );
    case 'Withdrawn':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
          {status}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
          {status}
        </span>
      );
  }
}

export function ToastBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    error: 'bg-red-50 border-red-200 text-red-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-blue-50 border-blue-200 text-blue-900',
  };
  const Icon =
    type === 'success'
      ? CheckCircle2
      : type === 'error'
      ? AlertCircle
      : type === 'warning'
      ? AlertTriangle
      : Info;

  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${styles[type]}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-60 hover:opacity-100 transition-opacity p-0.5"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// Architectural bed-slot schematic SVG (crisp, fast, never breaks)
function BedSlotGraphic({ capacity, occupied }: { capacity: number; occupied: number }) {
  const slots = Math.min(capacity, 6);
  return (
    <div className="flex items-center gap-1.5" aria-label={`${occupied} of ${capacity} beds occupied`}>
      {Array.from({ length: slots }).map((_, i) => {
        const isTaken = i < occupied;
        return (
          <div
            key={i}
            className={`h-2 flex-1 rounded-sm transition-colors ${
              isTaken ? 'bg-navy-800' : 'bg-emerald-500/35 border border-emerald-600/30'
            }`}
            title={isTaken ? `Bed ${i + 1}: Occupied` : `Bed ${i + 1}: Available`}
          />
        );
      })}
    </div>
  );
}

export function RoomCard({
  room,
  onSelect,
  actionLabel,
  disabled,
}: {
  room: RoomRecord;
  onSelect?: (room: RoomRecord) => void;
  actionLabel?: string;
  disabled?: boolean;
}) {
  const barColor =
    room.status === 'Full'
      ? 'bg-red-600'
      : room.status === 'Partial'
      ? 'bg-amber-500'
      : 'bg-emerald-600';
  const occupancyPct = room.capacity > 0 ? Math.round((room.occupied / room.capacity) * 100) : 0;

  return (
    <div className="flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors">
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-mono tabular-nums leading-tight">
              Room {room.room_number}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {room.block} · Floor {room.floor} · {room.room_type}
            </p>
          </div>
          <RoomStatusText status={room.status} />
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 mb-4">
          <span className="inline-flex items-center gap-1">
            {room.has_ac ? (
              <Snowflake className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            ) : (
              <Wind className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
            {room.has_ac ? 'AC' : 'Non-AC'}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <BedDouble className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            {room.capacity} {room.capacity === 1 ? 'Bed' : 'Beds'}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Users className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            {room.occupied} Occupied
          </span>
        </div>

        <div className="space-y-2 mb-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium tabular-nums">
              <strong className="text-slate-900">{room.available}</strong> / {room.capacity} beds available
            </span>
            <span className="text-slate-400 font-mono tabular-nums">{occupancyPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${barColor}`}
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
          <BedSlotGraphic capacity={room.capacity} occupied={room.occupied} />
        </div>

        {room.notes && (
          <p className="text-xs text-slate-500 line-clamp-2 mb-4">{room.notes}</p>
        )}
      </div>

      {onSelect && actionLabel && (
        <button
          type="button"
          onClick={() => onSelect(room)}
          disabled={disabled}
          className="w-full mt-1 py-2 px-4 text-xs font-semibold rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-600 focus-visible:ring-offset-1"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function KpiMetric({
  label,
  value,
  subtext,
  icon: Icon,
  accentClass = 'text-royal-600 bg-blue-50',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        <p className="text-2xl font-bold text-slate-900 font-display tabular-nums mt-1 leading-tight">
          {value}
        </p>
        {subtext && <p className="text-xs text-slate-500 mt-1 truncate">{subtext}</p>}
      </div>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${accentClass}`}>
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center flex flex-col items-center">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-500 mt-1.5 max-w-md">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-royal-600 hover:bg-royal-700 rounded-lg transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
