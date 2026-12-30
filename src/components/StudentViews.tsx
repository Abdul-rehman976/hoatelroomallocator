import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BedDouble,
  Bell,
  Building2,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Search,
  Send,
  Snowflake,
  Users,
  Wind,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  NotificationRecord,
  RoomRecommendation,
  RoomRecord,
  RoomRequestRecord,
  StudentPreferences,
  SwapApplicationRecord,
  UserProfile,
} from '../types';
import {
  EmptyState,
  KpiMetric,
  RoomCard,
  ToastBanner,
  WorkflowStatusText,
} from './ui';

// 1. Student Dashboard
export function StudentDashboardView({
  user,
  rooms,
  requests,
  onNavigate,
  onQuickRequestRoom,
}: {
  user: UserProfile;
  rooms: RoomRecord[];
  requests: RoomRequestRecord[];
  onNavigate: (view: string) => void;
  onQuickRequestRoom: (room: RoomRecord) => void;
}) {
  const occupiedBeds = rooms.reduce((s, r) => s + r.occupied, 0);
  const availableBeds = rooms.reduce((s, r) => s + r.available, 0);
  const pendingReq = requests.find((r) => r.status === 'Pending');

  // Show example featured rooms (101 Full, 102 Partial, 103 Empty if present)
  const previewRooms = ['101', '102', '103']
    .map((no) => rooms.find((r) => r.room_number === no))
    .filter((r): r is RoomRecord => Boolean(r));
  const displayPreview = previewRooms.length > 0 ? previewRooms : rooms.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Primary Hero Banner with Single Dominant Action */}
      <div className="bg-[#0F1E3A] text-white rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl">
          <p className="text-xs font-semibold text-blue-200 mb-2">
            Welcome back, {user.name} · {user.roll_number}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Find Your Hostel Room
          </h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Inspect live bed availability, submit up to three ranked preferences, and pick from three tailored recommendations. Every final assignment requires administrator approval.
          </p>
        </div>
        <div className="shrink-0 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => onNavigate('request')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-royal-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
          >
            Request a Room
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pending request status notice */}
      {pendingReq && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Pending Request: Room {pendingReq.room_number} ({pendingReq.block}, {pendingReq.room_type})
            </p>
            <p className="text-xs text-amber-800 mt-0.5">
              Awaiting administrator approval. Your current room assignment has not changed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="text-xs font-semibold text-amber-900 underline underline-offset-2 whitespace-nowrap self-start sm:self-center"
          >
            View Request
          </button>
        </div>
      )}

      {/* 3-Column KPI Strip (PDF Figure 1) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiMetric
          label="Total Rooms"
          value={rooms.length}
          subtext="Active hostel inventory"
          icon={Building2}
        />
        <KpiMetric
          label="Occupied Beds"
          value={occupiedBeds}
          subtext="Currently allocated"
          icon={Users}
          accentClass="text-amber-700 bg-amber-50"
        />
        <KpiMetric
          label="Available Beds"
          value={availableBeds}
          subtext="Ready for requests"
          icon={BedDouble}
          accentClass="text-emerald-700 bg-emerald-50"
        />
      </div>

      {/* Current Room Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Current Room Assignment</p>
          {user.current_room ? (
            <p className="text-base font-bold text-slate-900 mt-0.5 font-mono tabular-nums">
              Room {user.current_room.room_number}{' '}
              <span className="font-sans font-normal text-sm text-slate-600">
                · {user.current_room.block} · Floor {user.current_room.floor} · {user.current_room.room_type} · {user.current_room.has_ac ? 'AC' : 'Non-AC'}
              </span>
            </p>
          ) : (
            <p className="text-sm font-medium text-slate-700 mt-0.5">
              You do not currently have an approved room assignment.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onNavigate(user.current_room ? 'swaps' : 'request')}
          className="px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
        >
          {user.current_room ? 'Browse Room Swaps' : 'Start Room Request'}
        </button>
      </div>

      {/* Live Availability Preview */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-slate-900">Room Availability (Live)</h2>
          <button
            type="button"
            onClick={() => onNavigate('availability')}
            className="text-xs font-semibold text-royal-600 hover:text-royal-700 whitespace-nowrap"
          >
            View All Rooms →
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {displayPreview.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              onSelect={onQuickRequestRoom}
              actionLabel={room.available > 0 ? 'Request Room' : 'Full'}
              disabled={room.available <= 0}
            />
          ))}
        </div>
      </div>

      {/* 3-Step Horizontal Flow Guide */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {[
          ['1', 'Check Availability', 'Review Full (red), Partial (amber), and Empty (green) rooms before applying.'],
          ['2', 'Enter Preferences', 'Pick your room type, floor, AC preference, roommate roll, and top-3 rooms.'],
          ['3', 'Select & Submit', 'Pick from 3 recommendations to send a Pending request for admin approval.'],
        ].map(([num, title, desc], idx) => (
          <div key={num} className={idx > 0 ? 'pt-4 md:pt-0 md:pl-6' : ''}>
            <div className="flex items-center gap-2.5 mb-1.5">
              <span className="w-6 h-6 rounded-full bg-blue-50 text-royal-600 font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                {num}
              </span>
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed pl-8.5">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// 2. Request a Room View (Preferences -> Top 3 Recommendations -> Submit Pending Request)
export function RequestRoomView({
  rooms,
  preselectedRoomId,
  onSubmitted,
  onClearPreselect,
}: {
  rooms: RoomRecord[];
  preselectedRoomId?: number | null;
  onSubmitted: () => Promise<void>;
  onClearPreselect: () => void;
}) {
  const openRooms = rooms.filter((r) => r.available > 0);
  const [roomType, setRoomType] = useState<string>('Double');
  const [floor, setFloor] = useState<string>('');
  const [wantsAc, setWantsAc] = useState<string>('1');
  const [pref1, setPref1] = useState<string>('');
  const [pref2, setPref2] = useState<string>('');
  const [pref3, setPref3] = useState<string>('');
  const [roommateRoll, setRoommateRoll] = useState<string>('');
  const [studentNote, setStudentNote] = useState<string>('');

  const [recommendations, setRecommendations] = useState<RoomRecommendation[] | null>(null);
  const [explanationNote, setExplanationNote] = useState<string>('');
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    apiRequest<{ preferences: StudentPreferences | null }>('/api/student/preferences')
      .then((res) => {
        if (res.preferences) {
          if (res.preferences.preferred_room_type) setRoomType(res.preferences.preferred_room_type);
          if (res.preferences.preferred_floor) setFloor(String(res.preferences.preferred_floor));
          if (res.preferences.wants_ac !== null && res.preferences.wants_ac !== undefined) {
            setWantsAc(String(res.preferences.wants_ac));
          }
          if (res.preferences.preferred_room_id_1) setPref1(String(res.preferences.preferred_room_id_1));
          if (res.preferences.preferred_room_id_2) setPref2(String(res.preferences.preferred_room_id_2));
          if (res.preferences.preferred_room_id_3) setPref3(String(res.preferences.preferred_room_id_3));
          if (res.preferences.preferred_roommate_roll) setRoommateRoll(res.preferences.preferred_roommate_roll);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (preselectedRoomId) {
      setPref1(String(preselectedRoomId));
      const room = rooms.find((r) => r.id === preselectedRoomId);
      if (room) {
        setRoomType(room.room_type);
        setFloor(String(room.floor));
        setWantsAc(String(room.has_ac));
        setFeedback({
          type: 'info',
          message: `Room ${room.room_number} set as your #1 choice. Click "Get Recommendations" to verify eligibility and submit.`,
        });
      }
      onClearPreselect();
    }
  }, [preselectedRoomId, rooms, onClearPreselect]);

  async function handleGenerateRecommendations(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setLoadingRecs(true);
    try {
      const res = await apiRequest<{ recommendations: RoomRecommendation[]; explanationNote: string }>(
        '/api/student/recommendations',
        {
          method: 'POST',
          body: JSON.stringify({
            preferred_room_type: roomType || null,
            preferred_floor: floor ? Number(floor) : null,
            wants_ac: wantsAc === '' ? null : Number(wantsAc),
            preferred_room_id_1: pref1 ? Number(pref1) : null,
            preferred_room_id_2: pref2 ? Number(pref2) : null,
            preferred_room_id_3: pref3 ? Number(pref3) : null,
            preferred_roommate_roll: roommateRoll.trim() || null,
          }),
        }
      );
      setRecommendations(res.recommendations);
      setExplanationNote(res.explanationNote);
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message || 'Could not compute recommendations.' });
    } finally {
      setLoadingRecs(false);
    }
  }

  async function handleSubmitRequest(rec: RoomRecommendation) {
    setFeedback(null);
    setSubmittingId(rec.room_id);
    try {
      await apiRequest('/api/student/requests', {
        method: 'POST',
        body: JSON.stringify({
          selected_room_id: rec.room_id,
          preference_rank: rec.preference_rank,
          match_score: rec.match_score,
          match_explanation: rec.explanation,
          student_note: studentNote,
        }),
      });
      setFeedback({
        type: 'success',
        message: `Request for Room ${rec.room_number} submitted with Pending status. Your current room will not change until an administrator approves it.`,
      });
      await onSubmitted();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message || 'Could not submit room request.' });
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Request a Room</h1>
        <p className="text-sm text-slate-500 mt-1">
          Submit your preferences to receive up to three eligible room options ranked by live bed availability and preference penalty (0 / 1 / 2).
        </p>
      </div>

      {feedback && (
        <ToastBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <form
        onSubmit={handleGenerateRecommendations}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pref-type" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Preferred Room Type
            </label>
            <select
              id="pref-type"
              value={roomType}
              onChange={(e) => setRoomType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
            >
              <option value="">Any Type</option>
              <option value="Single">Single (1 Bed)</option>
              <option value="Double">Double (2 Beds)</option>
              <option value="Triple">Triple (3 Beds)</option>
              <option value="Quad">Quad (4 Beds)</option>
            </select>
          </div>
          <div>
            <label htmlFor="pref-floor" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Preferred Floor
            </label>
            <select
              id="pref-floor"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
            >
              <option value="">Any Floor</option>
              <option value="1">Floor 1 (Ground)</option>
              <option value="2">Floor 2</option>
              <option value="3">Floor 3</option>
            </select>
          </div>
          <div>
            <label htmlFor="pref-ac" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Air Conditioning
            </label>
            <select
              id="pref-ac"
              value={wantsAc}
              onChange={(e) => setWantsAc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
            >
              <option value="">No Preference</option>
              <option value="1">AC Preferred</option>
              <option value="0">Non-AC Preferred</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          {[
            ['pref1', '1st Choice Room (Penalty 0)', pref1, setPref1],
            ['pref2', '2nd Choice Room (Penalty 1)', pref2, setPref2],
            ['pref3', '3rd Choice Room (Penalty 2)', pref3, setPref3],
          ].map(([id, label, value, setter]) => (
            <div key={id as string}>
              <label htmlFor={id as string} className="block text-xs font-semibold text-slate-700 mb-1.5">
                {label as string}
              </label>
              <select
                id={id as string}
                value={value as string}
                onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
              >
                <option value="">Select open room (optional)</option>
                {openRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} — {r.room_type}, {r.has_ac ? 'AC' : 'Non-AC'} ({r.available} open)
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-mate" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Preferred Roommate Roll Number (Optional)
            </label>
            <input
              id="pref-mate"
              type="text"
              value={roommateRoll}
              onChange={(e) => setRoommateRoll(e.target.value)}
              placeholder="e.g., CS-2304"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-royal-600"
            />
          </div>
          <div>
            <label htmlFor="pref-note" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Note for Administrator (Optional)
            </label>
            <input
              id="pref-note"
              type="text"
              value={studentNote}
              onChange={(e) => setStudentNote(e.target.value)}
              placeholder="Quiet study preference, medical ground-floor need..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <p className="text-xs text-slate-500">
            Selecting a recommendation creates a Pending request — it does not reserve a bed until approved.
          </p>
          <button
            type="submit"
            disabled={loadingRecs}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Search className="w-4 h-4" />
            {loadingRecs ? 'Finding Matches...' : 'Get Recommendations'}
          </button>
        </div>
      </form>

      {recommendations !== null && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Top {recommendations.length} Recommended {recommendations.length === 1 ? 'Room' : 'Rooms'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{explanationNote}</p>
          </div>

          {recommendations.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No open rooms available"
              description="All active rooms are currently full. Please check back later or contact the hostel office."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recommendations.map((rec) => (
                <div
                  key={rec.room_id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-royal-600/50 transition-colors"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-royal-600">
                        Option {rec.rank}
                      </span>
                      <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                        {rec.match_score}% match
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                      Room {rec.room_number}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rec.block} · Floor {rec.floor} · {rec.room_type} · {rec.has_ac ? 'AC' : 'Non-AC'}
                    </p>

                    <div className="flex items-center gap-3 text-xs text-slate-700 mt-4 pt-3 border-t border-slate-100">
                      <span className="inline-flex items-center gap-1">
                        {rec.has_ac ? <Snowflake className="w-3.5 h-3.5 text-blue-600" /> : <Wind className="w-3.5 h-3.5 text-slate-400" />}
                        {rec.has_ac ? 'AC' : 'Non-AC'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-semibold text-emerald-700">
                        {rec.available} of {rec.capacity} beds open
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                      {rec.explanation}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-2 tabular-nums">
                      Preference penalty: {rec.penalty}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={submittingId !== null}
                    onClick={() => handleSubmitRequest(rec)}
                    className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submittingId === rec.room_id ? 'Submitting...' : 'Select & Submit Request'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 3. My Room View
export function MyRoomView({
  user,
  onNavigate,
}: {
  user: UserProfile;
  onNavigate: (view: string) => void;
}) {
  if (!user.current_room) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Room</h1>
        <EmptyState
          icon={BedDouble}
          title="No room assigned yet"
          description="Once an administrator approves one of your room requests or commits an AI allocation batch, your room details and roommates will appear here."
          actionLabel="Request a Room"
          onAction={() => onNavigate('request')}
        />
      </div>
    );
  }

  const r = user.current_room;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Room</h1>
        <p className="text-sm text-slate-500 mt-1">
          Your active approved room assignment and current roommates.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              Room {r.room_number}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {r.block} · Floor {r.floor} · {r.room_type} Sharing · {r.has_ac ? 'Air-Conditioned' : 'Non-AC'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('swaps')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
          >
            <ArrowLeftRight className="w-4 h-4" />
            Apply for Room Swap
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-5 border-b border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500">Capacity</p>
            <p className="font-semibold text-slate-900 tabular-nums mt-0.5">{r.capacity} Beds</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Assigned Date</p>
            <p className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {new Date(r.assigned_date + 'Z').toLocaleDateString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Roommates</p>
            <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {r.roommates.length} {r.roommates.length === 1 ? 'student' : 'students'} sharing
            </p>
          </div>
        </div>

        <div className="pt-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Current Roommates</h3>
          {r.roommates.length === 0 ? (
            <p className="text-sm text-slate-500">No other students are currently assigned to this room.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {r.roommates.map((m) => (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{m.name}</p>
                    <p className="text-xs text-slate-500">{m.department ?? 'Hostel Resident'}</p>
                  </div>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">{m.roll_number}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 4. Room Swap Workflow View
export function RoomSwapView({
  user,
  swaps,
  onChanged,
}: {
  user: UserProfile;
  swaps: SwapApplicationRecord[];
  onChanged: () => Promise<void>;
}) {
  const [desiredType, setDesiredType] = useState('Double');
  const [desiredFloor, setDesiredFloor] = useState('');
  const [desiredAc, setDesiredAc] = useState('1');
  const [reason, setReason] = useState('');
  const [interestNote, setInterestNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const myActiveSwap = swaps.find(
    (s) => s.is_owner && !['Completed', 'Rejected', 'Withdrawn'].includes(s.status)
  );
  const otherOpenSwaps = swaps.filter(
    (s) => !s.is_owner && ['Open', 'Interest Received'].includes(s.status)
  );

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      await apiRequest('/api/swaps', {
        method: 'POST',
        body: JSON.stringify({
          desired_room_type: desiredType || null,
          desired_floor: desiredFloor ? Number(desiredFloor) : null,
          desired_ac: desiredAc === '' ? null : Number(desiredAc),
          reason,
        }),
      });
      setReason('');
      setFeedback({ type: 'success', message: 'Swap application published. Other allocated students can now express interest.' });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleInterest(appId: number) {
    setFeedback(null);
    setBusy(true);
    try {
      await apiRequest(`/api/swaps/${appId}/interest`, {
        method: 'POST',
        body: JSON.stringify({ message: interestNote }),
      });
      setInterestNote('');
      setFeedback({ type: 'success', message: 'Interest sent! The applicant can now match your offer to submit it for admin approval.' });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleMatch(appId: number, interestId: number) {
    setFeedback(null);
    setBusy(true);
    try {
      await apiRequest(`/api/swaps/${appId}/match/${interestId}`, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Swap match submitted to the administrator for final approval. Both rooms remain unchanged until approved.' });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdraw(appId: number) {
    setFeedback(null);
    setBusy(true);
    try {
      await apiRequest(`/api/swaps/${appId}/withdraw`, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Swap application withdrawn.' });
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
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Room Swap</h1>
        <p className="text-sm text-slate-500 mt-1">
          Publish a swap request or browse open applications. Both students keep their current rooms until the administrator commits the atomic exchange.
        </p>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {!user.current_room ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="Room assignment required"
          description="You must hold an approved active room before publishing or responding to a room swap."
        />
      ) : myActiveSwap ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-500">Your Active Swap Application</p>
              <h2 className="text-lg font-bold text-slate-900 font-mono mt-0.5">
                Current: Room {myActiveSwap.current_room_number} ({myActiveSwap.current_room_type})
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Seeking: {myActiveSwap.desired_room_type || 'Any Type'} · Floor {myActiveSwap.desired_floor || 'Any'} ·{' '}
                {myActiveSwap.desired_ac === null ? 'AC or Non-AC' : myActiveSwap.desired_ac ? 'AC' : 'Non-AC'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <WorkflowStatusText status={myActiveSwap.status} />
              {myActiveSwap.status !== 'Completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleWithdraw(myActiveSwap.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Withdraw
                </button>
              )}
            </div>
          </div>

          {myActiveSwap.reason && (
            <p className="text-sm text-slate-600">{myActiveSwap.reason}</p>
          )}

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Interested Students ({myActiveSwap.interests.length})
            </h3>
            {myActiveSwap.interests.length === 0 ? (
              <p className="text-xs text-slate-500">No students have expressed interest yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {myActiveSwap.interests.map((intr) => (
                  <div key={intr.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {intr.interested_student_name} · <span className="font-mono text-xs text-slate-600">Room {intr.current_room_number}</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {intr.current_room_type} · Floor {intr.current_room_floor} · {intr.current_room_ac ? 'AC' : 'Non-AC'}
                      </p>
                      {intr.message && <p className="text-xs text-slate-600 mt-1">{intr.message}</p>}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <WorkflowStatusText status={intr.status} />
                      {myActiveSwap.status === 'Interest Received' && intr.status === 'Interested' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMatch(myActiveSwap.id, intr.id)}
                          className="px-3.5 py-1.5 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                        >
                          Select Match
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Publish a Swap Application</h2>
            <span className="text-xs text-slate-500 font-mono">
              Current: Room {user.current_room.room_number}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sw-type" className="block text-xs font-semibold text-slate-700 mb-1">Desired Type</label>
              <select
                id="sw-type"
                value={desiredType}
                onChange={(e) => setDesiredType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
              >
                <option value="">Any Type</option>
                <option value="Single">Single</option>
                <option value="Double">Double</option>
                <option value="Triple">Triple</option>
                <option value="Quad">Quad</option>
              </select>
            </div>
            <div>
              <label htmlFor="sw-floor" className="block text-xs font-semibold text-slate-700 mb-1">Desired Floor</label>
              <select
                id="sw-floor"
                value={desiredFloor}
                onChange={(e) => setDesiredFloor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
              >
                <option value="">Any Floor</option>
                <option value="1">Floor 1</option>
                <option value="2">Floor 2</option>
                <option value="3">Floor 3</option>
              </select>
            </div>
            <div>
              <label htmlFor="sw-ac" className="block text-xs font-semibold text-slate-700 mb-1">AC Preference</label>
              <select
                id="sw-ac"
                value={desiredAc}
                onChange={(e) => setDesiredAc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-royal-600"
              >
                <option value="">Either</option>
                <option value="1">AC</option>
                <option value="0">Non-AC</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="sw-reason" className="block text-xs font-semibold text-slate-700 mb-1">Reason / Swap Note</label>
            <input
              id="sw-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the room features or location you are looking for..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-royal-600"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            Publish Swap Application
          </button>
        </form>
      )}

      {/* Open Swaps Board */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Open Swap Applications</h2>
          <input
            type="text"
            value={interestNote}
            onChange={(e) => setInterestNote(e.target.value)}
            placeholder="Optional message when expressing interest..."
            className="sm:w-72 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-royal-600"
          />
        </div>

        {otherOpenSwaps.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="No open swap applications right now"
            description="When other allocated students publish swap offers, they will appear here without exposing private contact details."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {otherOpenSwaps.map((app) => (
              <div key={app.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-bold text-slate-900 font-mono">
                      Offering Room {app.current_room_number}
                    </span>
                    <WorkflowStatusText status={app.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {app.current_room_block} · Floor {app.current_room_floor} · {app.current_room_type} · {app.current_room_ac ? 'AC' : 'Non-AC'}
                  </p>
                  <p className="text-xs text-slate-700 mt-3">
                    <strong>Seeking:</strong> {app.desired_room_type || 'Any Type'} · Floor {app.desired_floor || 'Any'} ·{' '}
                    {app.desired_ac === null ? 'Either AC/Non-AC' : app.desired_ac ? 'AC' : 'Non-AC'}
                  </p>
                  {app.reason && <p className="text-xs text-slate-600 mt-2">{app.reason}</p>}
                  <p className="text-[11px] text-slate-400 mt-2">Posted by {app.owner_name}</p>
                </div>

                {user.current_room && (
                  <button
                    type="button"
                    disabled={busy || app.has_expressed_interest}
                    onClick={() => handleInterest(app.id)}
                    className="w-full py-2 px-4 text-xs font-semibold rounded-lg border border-royal-600 text-royal-600 hover:bg-blue-50 disabled:opacity-50 disabled:border-slate-300 disabled:text-slate-500 transition-colors"
                  >
                    {app.has_expressed_interest ? 'Interest Sent' : 'Express Swap Interest'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 5. My Requests View
export function MyRequestsView({
  requests,
  onChanged,
  onNavigate,
}: {
  requests: RoomRequestRecord[];
  onChanged: () => Promise<void>;
  onNavigate: (view: string) => void;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  async function handleWithdraw(id: number) {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiRequest(`/api/student/requests/${id}/withdraw`, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Pending request withdrawn.' });
      await onChanged();
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Requests</h1>
          <p className="text-sm text-slate-500 mt-1">
            Track pending, approved, and rejected room requests along with administrator notes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('request')}
          className="px-4 py-2 bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
        >
          New Room Request
        </button>
      </div>

      {feedback && (
        <ToastBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {requests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No room requests submitted"
          description="Submit your room preferences and pick from three recommended options to create your first request."
          actionLabel="Request a Room"
          onAction={() => onNavigate('request')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                <th className="py-3 px-4">Room</th>
                <th className="py-3 px-4">Details</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Admin Note</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/60">
                  <td className="py-3.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    Room {r.room_number}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600">
                    <div>{r.block} · Floor {r.floor} · {r.room_type}</div>
                    <div className="text-slate-400 mt-0.5 tabular-nums">
                      Match {r.match_score}% · Submitted {new Date(r.created_at + 'Z').toLocaleDateString()}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <WorkflowStatusText status={r.status} />
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                    {r.admin_note || (r.status === 'Pending' ? 'Awaiting review' : '—')}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    {r.status === 'Pending' ? (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleWithdraw(r.id)}
                        className="text-xs font-semibold text-red-700 hover:text-red-800 whitespace-nowrap"
                      >
                        Withdraw
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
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

// 6. Notifications View
export function NotificationsView({
  notifications,
  onMarkAllRead,
}: {
  notifications: NotificationRecord[];
  onMarkAllRead: () => Promise<void>;
}) {
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-500 mt-1">
            Status updates for your room requests, swap proposals, and approved allocations.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Updates about room requests, approvals, and swaps will appear here automatically."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {notifications.map((n) => (
            <div key={n.id} className={`p-5 flex items-start gap-3 ${!n.is_read ? 'bg-blue-50/40' : ''}`}>
              <CheckCircle2
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  n.category === 'success'
                    ? 'text-emerald-600'
                    : n.category === 'warning'
                    ? 'text-amber-600'
                    : 'text-royal-600'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {new Date(n.created_at + 'Z').toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
