import React, { useMemo, useState } from 'react';
import { BedDouble, Building2, CheckCircle2, Search, XCircle } from 'lucide-react';
import type { RoomRecord } from '../types';
import { EmptyState, KpiMetric, RoomCard } from './ui';

export function LiveAvailabilityView({
  rooms,
  onQuickRequest,
  isStudent,
}: {
  rooms: RoomRecord[];
  onQuickRequest?: (room: RoomRecord) => void;
  isStudent: boolean;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Empty' | 'Partial' | 'Full'>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [acFilter, setAcFilter] = useState<'All' | 'AC' | 'Non-AC'>('All');

  const totals = useMemo(() => {
    return {
      totalRooms: rooms.length,
      occupiedBeds: rooms.reduce((s, r) => s + r.occupied, 0),
      availableBeds: rooms.reduce((s, r) => s + r.available, 0),
      fullRooms: rooms.filter((r) => r.status === 'Full').length,
    };
  }, [rooms]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (typeFilter !== 'All' && r.room_type !== typeFilter) return false;
      if (acFilter === 'AC' && !r.has_ac) return false;
      if (acFilter === 'Non-AC' && r.has_ac) return false;
      if (
        q &&
        !r.room_number.toLowerCase().includes(q) &&
        !r.block.toLowerCase().includes(q) &&
        !r.room_type.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rooms, query, statusFilter, typeFilter, acFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Live Room Availability</h1>
        <p className="text-sm text-slate-500 mt-1">
          Every room's available-bed count is calculated directly from total capacity minus active database occupants.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiMetric label="Active Rooms" value={totals.totalRooms} subtext="Across Block A & Block B" icon={Building2} />
        <KpiMetric
          label="Occupied Beds"
          value={totals.occupiedBeds}
          subtext="Currently assigned"
          icon={BedDouble}
          accentClass="text-amber-700 bg-amber-50"
        />
        <KpiMetric
          label="Available Beds"
          value={totals.availableBeds}
          subtext="Open for requests"
          icon={CheckCircle2}
          accentClass="text-emerald-700 bg-emerald-50"
        />
        <KpiMetric
          label="Full Rooms"
          value={totals.fullRooms}
          subtext="Zero beds open"
          icon={XCircle}
          accentClass="text-red-700 bg-red-50"
        />
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Filter by status">
            {(['All', 'Empty', 'Partial', 'Full'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by room type"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-royal-600"
          >
            <option value="All">All Types</option>
            <option value="Single">Single</option>
            <option value="Double">Double</option>
            <option value="Triple">Triple</option>
            <option value="Quad">Quad</option>
          </select>

          <select
            value={acFilter}
            onChange={(e) => setAcFilter(e.target.value as 'All' | 'AC' | 'Non-AC')}
            aria-label="Filter by AC status"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-royal-600"
          >
            <option value="All">AC & Non-AC</option>
            <option value="AC">AC Only</option>
            <option value="Non-AC">Non-AC Only</option>
          </select>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search room number or block..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-royal-600"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No rooms match these filters"
          description="Try resetting your status, room type, or search criteria to inspect all active hostel rooms."
          actionLabel="Reset Filters"
          onAction={() => {
            setQuery('');
            setStatusFilter('All');
            setTypeFilter('All');
            setAcFilter('All');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              onSelect={isStudent && onQuickRequest ? onQuickRequest : undefined}
              actionLabel={
                isStudent
                  ? room.available > 0
                    ? 'Request This Room'
                    : 'Room Full'
                  : undefined
              }
              disabled={room.available <= 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}
