import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  History,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, downloadProtectedCsv } from '../lib/api';
import type {
  AdminStudentRecord,
  AlgorithmRunResult,
  AllocationHistoryRecord,
  DashboardSummary,
  RoomRecord,
  RoomRequestRecord,
  SwapApplicationRecord,
} from '../types';
import {
  AlgorithmComparisonBarChart,
  AllocationDoughnutChart,
  OccupancyTrendChart,
  StackedBarChart,
} from './Charts';
import {
  EmptyState,
  KpiMetric,
  RoomStatusText,
  ToastBanner,
  WorkflowStatusText,
} from './ui';

// 1. Admin Overview Dashboard
export function AdminOverviewView({
  overview,
  requests,
  swaps,
  onNavigate,
  onChanged,
}: {
  overview: DashboardSummary | null;
  requests: RoomRequestRecord[];
  swaps: SwapApplicationRecord[];
  onNavigate: (view: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  if (!overview) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const pendingReqs = requests.filter((r) => r.status === 'Pending').slice(0, 5);
  const pendingSwap = swaps.find((s) => s.status === 'Pending Admin Approval');

  async function quickDecideRequest(id: number, decision: 'approve' | 'reject') {
    setBusyKey(`req-${id}`);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, admin_note: '' }),
      });
      setFeedback({
        type: 'success',
        message: decision === 'approve' ? 'Room request approved and database updated.' : 'Room request rejected.',
      });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  }

  async function quickDecideSwap(id: number, decision: 'approve' | 'reject') {
    setBusyKey(`swap-${id}`);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/swaps/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, admin_note: '' }),
      });
      setFeedback({
        type: 'success',
        message: decision === 'approve' ? 'Atomic room swap completed for both students.' : 'Swap proposal rejected.',
      });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Admin Overview</h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor occupancy, approve room requests and atomic swaps, and run AI allocation search.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
        >
          <Cpu className="w-4 h-4" />
          Open AI Allocation
        </button>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiMetric
          label="Total Students"
          value={overview.total_students}
          subtext={`${overview.allocated_students} allocated · ${overview.unassigned_students} waiting`}
          icon={Users}
        />
        <KpiMetric
          label="Total Rooms"
          value={overview.total_rooms}
          subtext={`${overview.room_status_counts.Full} full · ${overview.room_status_counts.Partial} partial · ${overview.room_status_counts.Empty} empty`}
          icon={Building2}
        />
        <KpiMetric
          label="Occupied Beds"
          value={overview.occupied_beds}
          subtext={`of ${overview.total_beds} active beds`}
          icon={BedDouble}
          accentClass="text-amber-700 bg-amber-50"
        />
        <KpiMetric
          label="Available Beds"
          value={overview.available_beds}
          subtext={`${overview.pending_requests} pending requests`}
          icon={CheckCircle2}
          accentClass="text-emerald-700 bg-emerald-50"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">Allocation Overview</h2>
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <AllocationDoughnutChart
              allocated={overview.allocated_students}
              unassigned={overview.unassigned_students}
            />
            <div className="space-y-3 text-sm w-full sm:w-auto">
              <div className="flex items-center justify-between sm:justify-start gap-6">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-royal-600" aria-hidden="true" />
                  Allocated
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {overview.allocated_students}
                </span>
              </div>
              <div className="flex items-center justify-between sm:justify-start gap-6">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" aria-hidden="true" />
                  Unassigned
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {overview.unassigned_students}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
                {overview.pending_swaps} matched swap{overview.pending_swaps === 1 ? '' : 's'} waiting for review
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-2">Room Usage Trend</h2>
          <OccupancyTrendChart trend={overview.trend} />
        </div>
      </div>

      {/* Pending Room Requests Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">
            Pending Room Requests ({overview.pending_requests})
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="text-xs font-semibold text-royal-600 hover:text-royal-700 whitespace-nowrap"
          >
            View All →
          </button>
        </div>

        {pendingReqs.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">No pending room requests to review.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Student</th>
                  <th className="py-2.5 pr-4">Requested Room</th>
                  <th className="py-2.5 pr-4">Open Beds</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingReqs.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{req.student_name}</div>
                      <div className="text-xs font-mono text-slate-500">{req.roll_number}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-800 whitespace-nowrap">
                      Room {req.room_number}
                      <span className="font-sans text-xs text-slate-500 ml-1.5">({req.room_type})</span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs tabular-nums">
                      <span className={req.room_available > 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                        {req.room_available} / {req.room_capacity}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <WorkflowStatusText status={req.status} />
                    </td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        disabled={busyKey === `req-${req.id}`}
                        onClick={() => quickDecideRequest(req.id, 'approve')}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md transition-colors disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `req-${req.id}`}
                        onClick={() => quickDecideRequest(req.id, 'reject')}
                        className="px-3 py-1 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-md transition-colors disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending Swap Approval Card */}
      {pendingSwap && (() => {
        const matched = pendingSwap.interests.find((i) => i.id === pendingSwap.matched_interest_id);
        return (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Swap Approval Request</h2>
              <button
                type="button"
                onClick={() => onNavigate('swaps')}
                className="text-xs font-semibold text-royal-600 hover:text-royal-700"
              >
                View All →
              </button>
            </div>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Student A</p>
                  <p className="text-sm font-bold text-slate-900">{pendingSwap.owner_name}</p>
                  <p className="text-xs font-mono text-slate-600">Room {pendingSwap.current_room_number}</p>
                </div>
                <ArrowLeftRight className="w-5 h-5 text-royal-600 shrink-0 hidden sm:block" />
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Student B</p>
                  <p className="text-sm font-bold text-slate-900">{matched?.interested_student_name ?? 'Matched Student'}</p>
                  <p className="text-xs font-mono text-slate-600">Room {matched?.current_room_number ?? '—'}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyKey === `swap-${pendingSwap.id}`}
                  onClick={() => quickDecideSwap(pendingSwap.id, 'approve')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  Approve Swap
                </button>
                <button
                  type="button"
                  disabled={busyKey === `swap-${pendingSwap.id}`}
                  onClick={() => quickDecideSwap(pendingSwap.id, 'reject')}
                  className="px-4 py-2 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg transition-colors"
                >
                  Reject
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// 2. Manage Rooms CRUD
export function AdminManageRoomsView({
  rooms,
  onChanged,
}: {
  rooms: RoomRecord[];
  onChanged: () => Promise<void>;
}) {
  const [editingRoom, setEditingRoom] = useState<RoomRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [roomNumber, setRoomNumber] = useState('');
  const [block, setBlock] = useState('Block A');
  const [floor, setFloor] = useState(1);
  const [roomType, setRoomType] = useState<'Single' | 'Double' | 'Triple' | 'Quad'>('Double');
  const [hasAc, setHasAc] = useState(true);
  const [capacity, setCapacity] = useState(2);
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  function openNew() {
    setEditingRoom(null);
    setRoomNumber('');
    setBlock('Block A');
    setFloor(1);
    setRoomType('Double');
    setHasAc(true);
    setCapacity(2);
    setActive(true);
    setNotes('');
    setShowForm(true);
    setFeedback(null);
  }

  function openEdit(r: RoomRecord) {
    setEditingRoom(r);
    setRoomNumber(r.room_number);
    setBlock(r.block);
    setFloor(r.floor);
    setRoomType(r.room_type);
    setHasAc(Boolean(r.has_ac));
    setCapacity(r.capacity);
    setActive(Boolean(r.active));
    setNotes(r.notes || '');
    setShowForm(true);
    setFeedback(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const payload = { room_number: roomNumber, block, floor, room_type: roomType, has_ac: hasAc, capacity, active, notes };
      if (editingRoom) {
        await apiRequest(`/api/admin/rooms/${editingRoom.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: `Room ${roomNumber} updated.` });
      } else {
        await apiRequest('/api/admin/rooms', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'success', message: `Room ${roomNumber} added to inventory.` });
      }
      setShowForm(false);
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Manage Rooms</h1>
          <p className="text-sm text-slate-500 mt-1">
            Add, edit, or deactivate hostel rooms. Available beds are always derived from capacity minus active occupants.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          Add Room
        </button>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              {editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add New Room'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700" aria-label="Close form">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room Number</label>
              <input
                type="text"
                required
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="305"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-royal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Block</label>
              <select value={block} onChange={(e) => setBlock(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option>Block A</option>
                <option>Block B</option>
                <option>Block C</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Floor</label>
              <input
                type="number"
                min={1}
                max={20}
                required
                value={floor}
                onChange={(e) => setFloor(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room Type</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as 'Single' | 'Double' | 'Triple' | 'Quad')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Single">Single</option>
                <option value="Double">Double</option>
                <option value="Triple">Triple</option>
                <option value="Quad">Quad</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Total Capacity</label>
              <input
                type="number"
                min={1}
                max={12}
                required
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Orientation, desk lamps, corner room..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center gap-5 pb-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} className="rounded" />
                Air-Conditioned
              </label>
              {editingRoom && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" />
                  Active
                </label>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-5 py-2 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg disabled:opacity-60">
              {busy ? 'Saving...' : editingRoom ? 'Save Changes' : 'Create Room'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
              <th className="py-3 px-4">Room</th>
              <th className="py-3 px-4">Location</th>
              <th className="py-3 px-4">Type / AC</th>
              <th className="py-3 px-4 text-right">Capacity</th>
              <th className="py-3 px-4 text-right">Occupied</th>
              <th className="py-3 px-4 text-right">Available</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rooms.map((r) => (
              <tr key={r.id} className={`hover:bg-slate-50/60 ${!r.active ? 'opacity-50' : ''}`}>
                <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                  Room {r.room_number}
                </td>
                <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                  {r.block} · Floor {r.floor}
                </td>
                <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                  {r.room_type} · {r.has_ac ? 'AC' : 'Non-AC'}
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{r.capacity}</td>
                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{r.occupied}</td>
                <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums">{r.available}</td>
                <td className="py-3 px-4">
                  {r.active ? <RoomStatusText status={r.status} /> : <span className="text-xs text-slate-500">Inactive</span>}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:text-royal-700"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 3. Manage Students View
export function AdminStudentsView({
  students,
  rooms,
  onChanged,
}: {
  students: AdminStudentRecord[];
  rooms: RoomRecord[];
  onChanged: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | 'Allocated' | 'Unassigned'>('All');
  const [editing, setEditing] = useState<AdminStudentRecord | null>(null);
  const [targetRoomId, setTargetRoomId] = useState<string>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      if (filter === 'Allocated' && !s.room_id) return false;
      if (filter === 'Unassigned' && s.room_id) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.roll_number.toLowerCase().includes(q) && !(s.department || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, query, filter]);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/students/${editing.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          room_id: targetRoomId === '' ? null : Number(targetRoomId),
          note: note || 'Manual assignment from student directory',
        }),
      });
      setFeedback({ type: 'success', message: `Updated room assignment for ${editing.name}.` });
      setEditing(null);
      setNote('');
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Manage Students</h1>
        <p className="text-sm text-slate-500 mt-1">
          Inspect student allocation statuses, preferred roommates, and perform controlled manual adjustments.
        </p>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['All', 'Allocated', 'Unassigned'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                filter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, roll, dept..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-royal-600"
          />
        </div>
      </div>

      {editing && (
        <form onSubmit={handleAssign} className="bg-white border border-royal-600/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Adjust Room: {editing.name} ({editing.roll_number})
            </h2>
            <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assign Room</label>
              <select
                value={targetRoomId}
                onChange={(e) => setTargetRoomId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Unassigned (Remove from room)</option>
                {rooms
                  .filter((r) => r.active && (r.available > 0 || r.id === editing.room_id))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_number} — {r.room_type}, {r.has_ac ? 'AC' : 'Non-AC'} ({r.available} open)
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reason for manual adjustment"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 text-xs font-semibold text-slate-600">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-1.5 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg">
              {busy ? 'Saving...' : 'Commit Assignment'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
              <th className="py-3 px-4">Roll No.</th>
              <th className="py-3 px-4">Student</th>
              <th className="py-3 px-4">Department</th>
              <th className="py-3 px-4">Assigned Room</th>
              <th className="py-3 px-4">Roommate Pref.</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/60">
                <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">{s.roll_number}</td>
                <td className="py-3 px-4">
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-[11px] text-slate-500">{s.email}</div>
                </td>
                <td className="py-3 px-4 text-xs text-slate-600">
                  {s.department} · Year {s.year ?? '—'}
                </td>
                <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                  {s.room_number ? (
                    <span className="text-slate-900 font-semibold">Room {s.room_number}</span>
                  ) : (
                    <span className="text-amber-700 font-sans font-medium">Unassigned</span>
                  )}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-slate-500">
                  {s.preferred_roommate_roll || '—'}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(s);
                      setTargetRoomId(s.room_id ? String(s.room_id) : '');
                      setNote('');
                    }}
                    className="text-xs font-semibold text-royal-600 hover:text-royal-700 whitespace-nowrap"
                  >
                    Assign / Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 4. AI Search Allocation & Algorithm Comparison View (A*, GBFS, UCS, BFS)
export function AdminAIAllocationView({ onChanged }: { onChanged: () => Promise<void> }) {
  const [results, setResults] = useState<AlgorithmRunResult[] | null>(null);
  const [meta, setMeta] = useState<{ student_count: number; total_unassigned: number; available_beds: number } | null>(null);
  const [selectedAlg, setSelectedAlg] = useState<'A*' | 'GBFS' | 'UCS' | 'BFS'>('A*');
  const [running, setRunning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function runComparison() {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        student_count: number;
        total_unassigned: number;
        available_beds: number;
        results: AlgorithmRunResult[];
      }>('/api/admin/ai/compare', {
        method: 'POST',
        body: JSON.stringify({ batch_limit: 10 }),
      });
      setResults(res.results);
      setMeta({
        student_count: res.student_count,
        total_unassigned: res.total_unassigned,
        available_beds: res.available_beds,
      });
      setSelectedAlg('A*');
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setRunning(false);
    }
  }

  async function applySelectedPlan() {
    const plan = results?.find((r) => r.algorithm === selectedAlg);
    if (!plan || plan.assignments.length === 0) return;
    setApplying(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ applied: number; skipped: number }>('/api/admin/ai/apply', {
        method: 'POST',
        body: JSON.stringify({
          algorithm: plan.algorithm,
          assignments: plan.assignments,
        }),
      });
      setFeedback({
        type: 'success',
        message: `Committed ${plan.algorithm} allocation plan atomically: ${res.applied} students assigned${res.skipped ? `, ${res.skipped} skipped` : ''}.`,
      });
      setResults(null);
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setApplying(false);
    }
  }

  const activePlan = results?.find((r) => r.algorithm === selectedAlg) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AI Allocation & Search Comparison</h1>
          <p className="text-sm text-slate-500 mt-1">
            Compare A*, GBFS, UCS, and BFS on unassigned students using live room capacities and the AL351 penalty function.
          </p>
        </div>
        <button
          type="button"
          onClick={runComparison}
          disabled={running}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 self-start sm:self-center"
        >
          <Cpu className="w-4 h-4" />
          {running ? 'Running Search...' : 'Run Algorithm Comparison'}
        </button>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* Penalty Model & Heuristic Note (PDF Sections 5.2 & 12) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h2 className="text-sm font-bold text-slate-900 mb-2">Penalty Function</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            1st choice = <strong className="font-mono text-slate-900">0</strong> · 2nd choice ={' '}
            <strong className="font-mono text-slate-900">1</strong> · 3rd choice ={' '}
            <strong className="font-mono text-slate-900">2</strong> · Outside choices ={' '}
            <strong className="font-mono text-slate-900">5</strong> · Unassigned ={' '}
            <strong className="font-mono text-slate-900">10</strong> · Split mutual roommate pair ={' '}
            <strong className="font-mono text-slate-900">+3</strong>.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900 mb-2">A* Heuristic Note</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Uses a capacity-aware admissible lower bound h(n) that caps demand per room slot so two remaining students never double-count the last available bed. If search hits its node budget, it reports a practical estimate rather than claiming guaranteed optimality.
          </p>
        </div>
      </div>

      {!results ? (
        <EmptyState
          icon={Cpu}
          title="Ready to compare search strategies"
          description="Click Run Algorithm Comparison to evaluate A*, GBFS, UCS, and BFS side-by-side against all unassigned students and open beds."
          actionLabel="Run Algorithm Comparison"
          onAction={runComparison}
        />
      ) : (
        <>
          {meta && (
            <div className="text-xs text-slate-600 font-medium">
              Evaluated <strong className="font-mono text-slate-900 tabular-nums">{meta.student_count}</strong> of{' '}
              <strong className="font-mono text-slate-900 tabular-nums">{meta.total_unassigned}</strong> unassigned students across{' '}
              <strong className="font-mono text-slate-900 tabular-nums">{meta.available_beds}</strong> open beds.
            </div>
          )}

          {/* Comparison Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {results.map((r) => {
              const selected = selectedAlg === r.algorithm;
              return (
                <button
                  key={r.algorithm}
                  type="button"
                  onClick={() => setSelectedAlg(r.algorithm)}
                  className={`text-left bg-white rounded-xl p-5 border transition-colors ${
                    selected ? 'border-royal-600 ring-1 ring-royal-600' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display font-bold text-lg text-slate-900">{r.algorithm}</span>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">{r.execution_ms} ms</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{r.role}</p>

                  <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-500">Total Penalty</div>
                      <div className="font-mono font-bold text-lg text-slate-900 tabular-nums">{r.total_penalty}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Nodes Expanded</div>
                      <div className="font-mono font-bold text-lg text-royal-600 tabular-nums">{r.nodes_expanded}</div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
                    {r.assigned_count} assigned · {r.unassigned_count} unassigned · {r.split_pairs.length} split pairs
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Penalty vs. Nodes Expanded</h2>
            <AlgorithmComparisonBarChart
              algorithms={results.map((r) => r.algorithm)}
              penalties={results.map((r) => r.total_penalty)}
              nodes={results.map((r) => r.nodes_expanded)}
            />
          </div>

          {activePlan && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Proposed Plan — {activePlan.algorithm} ({activePlan.role})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{activePlan.optimality_note}</p>
                </div>
                <button
                  type="button"
                  disabled={applying || activePlan.assigned_count === 0}
                  onClick={applySelectedPlan}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 self-start sm:self-center"
                >
                  {applying ? 'Committing...' : `Apply ${activePlan.algorithm} Plan`}
                </button>
              </div>

              {activePlan.assignments.length === 0 ? (
                <p className="text-sm text-slate-500">All students are already assigned.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="py-2.5 pr-4">Student</th>
                        <th className="py-2.5 pr-4">Proposed Room</th>
                        <th className="py-2.5 pr-4">Choice Rank</th>
                        <th className="py-2.5 pr-4 text-right">Penalty</th>
                        <th className="py-2.5">Explanation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activePlan.assignments.map((a) => (
                        <tr key={a.student_id} className="hover:bg-slate-50/60">
                          <td className="py-2.5 pr-4">
                            <span className="font-semibold text-slate-900">{a.student_name}</span>{' '}
                            <span className="text-xs font-mono text-slate-500">({a.roll_number})</span>
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs font-semibold whitespace-nowrap">
                            {a.room_number ? `Room ${a.room_number} (${a.room_type})` : <span className="text-red-700">Unassigned</span>}
                          </td>
                          <td className="py-2.5 pr-4 text-xs font-mono tabular-nums">
                            {a.preference_rank > 0 ? `#${a.preference_rank}` : a.preference_rank === 0 ? 'Other' : '—'}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold tabular-nums">
                            {a.penalty}
                          </td>
                          <td className="py-2.5 text-xs text-slate-600">{a.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// 5. Room Request Approvals Queue
export function AdminRequestApprovalsView({
  requests,
  onChanged,
}: {
  requests: RoomRequestRecord[];
  onChanged: () => Promise<void>;
}) {
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function decide(id: number, decision: 'approve' | 'reject') {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, admin_note: notes[id] || '' }),
      });
      setFeedback({
        type: 'success',
        message: decision === 'approve' ? 'Request approved and live availability refreshed.' : 'Request rejected and student notified.',
      });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Room Request Approvals</h1>
        <p className="text-sm text-slate-500 mt-1">
          Every approval revalidates live room capacity inside an atomic SQLite transaction before committing.
        </p>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {requests.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No room requests found"
          description="Submitted student room requests will appear here for administrator review."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-slate-900">{r.student_name}</span>
                  <span className="font-mono text-xs text-slate-500">{r.roll_number}</span>
                  <WorkflowStatusText status={r.status} />
                </div>
                <p className="text-sm text-slate-700">
                  Requested <strong className="font-mono">Room {r.room_number}</strong> ({r.block}, Floor {r.floor}, {r.room_type})
                  {' · '}
                  <span className={`font-mono text-xs font-semibold tabular-nums ${r.room_available > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {r.room_available} / {r.room_capacity} beds open
                  </span>
                </p>
                {r.match_explanation && <p className="text-xs text-slate-500">{r.match_explanation}</p>}
                {r.student_note && <p className="text-xs text-slate-600">Student note: “{r.student_note}”</p>}
                {r.admin_note && r.status !== 'Pending' && (
                  <p className="text-xs text-slate-500">Admin decision note: {r.admin_note}</p>
                )}
              </div>

              {r.status === 'Pending' && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Optional admin note..."
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:w-48"
                  />
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r.id, 'approve')}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => decide(r.id, 'reject')}
                    className="px-4 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 6. Swap Approvals Queue (with BFS Planner Preview)
export function AdminSwapApprovalsView({
  swaps,
  onChanged,
}: {
  swaps: SwapApplicationRecord[];
  onChanged: () => Promise<void>;
}) {
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [planPreview, setPlanPreview] = useState<{ id: number; steps: number; path: Array<{ action: string; description: string }> } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function previewBfs(swapId: number) {
    try {
      const res = await apiRequest<{ plan: { steps: number; path: Array<{ action: string; description: string }> } }>(
        `/api/admin/ai/swap-plan/${swapId}`
      );
      setPlanPreview({ id: swapId, ...res.plan });
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    }
  }

  async function decide(id: number, decision: 'approve' | 'reject') {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/swaps/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, admin_note: notes[id] || '' }),
      });
      setFeedback({
        type: 'success',
        message: decision === 'approve' ? 'Atomic swap committed: both students exchanged rooms in one transaction.' : 'Swap proposal rejected; no rooms changed.',
      });
      setPlanPreview(null);
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Swap Approvals</h1>
        <p className="text-sm text-slate-500 mt-1">
          Approving a matched swap exchanges both students inside one atomic SQLite transaction — if either fails, both roll back.
        </p>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {swaps.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="No swap applications"
          description="Published student room swaps and matched proposals awaiting approval will appear here."
        />
      ) : (
        <div className="space-y-4">
          {swaps.map((s) => {
            const matched = s.interests.find((i) => i.id === s.matched_interest_id);
            return (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <span className="font-mono text-xs text-slate-500">Swap #{s.id}</span>
                      <WorkflowStatusText status={s.status} />
                    </div>
                    {matched ? (
                      <div className="flex flex-wrap items-center gap-3 text-sm mt-1">
                        <span className="font-semibold text-slate-900">
                          {s.owner_name} <span className="font-mono text-xs text-slate-600">(Room {s.current_room_number})</span>
                        </span>
                        <ArrowLeftRight className="w-4 h-4 text-royal-600" />
                        <span className="font-semibold text-slate-900">
                          {matched.interested_student_name}{' '}
                          <span className="font-mono text-xs text-slate-600">(Room {matched.current_room_number})</span>
                        </span>
                      </div>
                    ) : (
                      <p className="text-sm font-semibold text-slate-900 mt-1">
                        {s.owner_name} (Room {s.current_room_number}) — awaiting match
                      </p>
                    )}
                    {s.reason && <p className="text-xs text-slate-500 mt-1">{s.reason}</p>}
                  </div>

                  {s.status === 'Pending Admin Approval' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => previewBfs(s.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-royal-600 border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        BFS Plan
                      </button>
                      <input
                        type="text"
                        placeholder="Optional note..."
                        value={notes[s.id] || ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-40"
                      />
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => decide(s.id, 'approve')}
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                      >
                        Approve Swap
                      </button>
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => decide(s.id, 'reject')}
                        className="px-4 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>

                {planPreview && planPreview.id === s.id && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-2">
                    <div className="font-semibold text-slate-900">
                      BFS Swap Plan ({planPreview.steps} atomic step)
                    </div>
                    {planPreview.path.map((p, i) => (
                      <div key={i} className="text-slate-600">
                        <strong className="text-slate-800">{i + 1}. {p.action}:</strong> {p.description}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 7. Allocation History Audit Trail
export function AdminHistoryView({
  history,
  swapHistory,
}: {
  history: AllocationHistoryRecord[];
  swapHistory: Array<Record<string, unknown>>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Allocation History</h1>
        <p className="text-sm text-slate-500 mt-1">
          Complete audit trail of every approved room assignment, AI batch allocation, manual change, and atomic swap.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-bold text-slate-900">Room Allocation Events ({history.length})</h2>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No history records yet.</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/60">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Transition</th>
                <th className="py-2.5 px-4">Action Type</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4">
                    <span className="font-semibold text-slate-900">{h.student_name}</span>
                    <span className="font-mono text-xs text-slate-500 ml-1.5">({h.roll_number})</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                    {h.old_room_number ? `Room ${h.old_room_number}` : 'Unassigned'} →{' '}
                    {h.new_room_number ? `Room ${h.new_room_number}` : 'Unassigned'}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{h.action_type}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{h.actor}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                    {new Date(h.created_at + 'Z').toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {swapHistory.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Swap Decision Log ({swapHistory.length})</h2>
          </div>
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/60">
                <th className="py-2.5 px-4">Student A</th>
                <th className="py-2.5 px-4">Student B</th>
                <th className="py-2.5 px-4">Decision</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {swapHistory.map((sh) => (
                <tr key={String(sh.id)}>
                  <td className="py-2.5 px-4 text-xs">
                    <strong>{String(sh.student_a_name)}</strong>{' '}
                    <span className="font-mono text-slate-500">({String(sh.a_old_room)} → {String(sh.a_new_room)})</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    <strong>{String(sh.student_b_name)}</strong>{' '}
                    <span className="font-mono text-slate-500">({String(sh.b_old_room)} → {String(sh.b_new_room)})</span>
                  </td>
                  <td className="py-2.5 px-4"><WorkflowStatusText status={String(sh.decision)} /></td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{String(sh.actor)}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(String(sh.created_at) + 'Z').toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// 8. Analytics & CSV Export View
export function AdminAnalyticsView({ overview }: { overview: DashboardSummary | null }) {
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function handleExport() {
    setExporting(true);
    setFeedback(null);
    try {
      await downloadProtectedCsv('/api/admin/export/allocations.csv', 'approved_hostel_allocations.csv');
      setFeedback({ type: 'success', message: 'CSV exported with all current approved database allocations.' });
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setExporting(false);
    }
  }

  if (!overview) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Analytics & CSV Export</h1>
          <p className="text-sm text-slate-500 mt-1">
            Inspect occupancy breakdowns by room type and floor, and download approved allocations as CSV.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F1E3A] hover:bg-[#162B52] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap self-start sm:self-center disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Exporting...' : 'Download Allocations CSV'}
        </button>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-3">Occupancy by Room Type</h2>
          <StackedBarChart
            labels={overview.type_breakdown.map((t) => t.room_type)}
            occupied={overview.type_breakdown.map((t) => t.occupied_beds)}
            available={overview.type_breakdown.map((t) => t.available_beds)}
            ariaLabel="Occupancy by room type chart"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-slate-900 mb-3">Occupancy by Floor</h2>
          <StackedBarChart
            labels={overview.floor_breakdown.map((f) => `Floor ${f.floor}`)}
            occupied={overview.floor_breakdown.map((f) => f.occupied_beds)}
            available={overview.floor_breakdown.map((f) => f.available_beds)}
            ariaLabel="Occupancy by floor chart"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Export Format Verification</h3>
          <p className="text-xs text-slate-500 mt-1">
            Includes Roll Number, Student Name, Department, Year, Room Number, Block, Floor, Room Type, AC Status, Assigned Date, and Assigned By for all {overview.allocated_students} active approved allocations.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
        >
          Export CSV
        </button>
      </div>
    </div>
  );
}
