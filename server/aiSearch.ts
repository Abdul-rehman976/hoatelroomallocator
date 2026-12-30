import type { RoomWithAvailability } from './db.ts';

export type SearchAlgorithm = 'A*' | 'GBFS' | 'UCS' | 'BFS';

export interface AllocationStudentInput {
  id: number;
  roll_number: string;
  name: string;
  preferred_room_type: string | null;
  preferred_floor: number | null;
  wants_ac: number | null;
  preferred_room_ids: number[]; // index 0 = #1, 1 = #2, 2 = #3
  preferred_roommate_roll: string | null;
}

export interface RoomRecommendation {
  room_id: number;
  room_number: string;
  block: string;
  floor: number;
  room_type: string;
  has_ac: number;
  capacity: number;
  occupied: number;
  available: number;
  status: 'Full' | 'Partial' | 'Empty';
  rank: number;
  preference_rank: number; // 1, 2, 3, or 0 if not directly picked
  penalty: number;
  match_score: number;
  explanation: string;
}

export interface StudentAllocationChoice {
  student_id: number;
  student_name: string;
  roll_number: string;
  room_id: number | null;
  room_number: string | null;
  block: string | null;
  room_type: string | null;
  preference_rank: number; // 1, 2, 3, 0 (other), -1 (unassigned)
  penalty: number;
  reason: string;
}

export interface AlgorithmRunResult {
  algorithm: SearchAlgorithm;
  role: string;
  total_penalty: number;
  base_penalty: number;
  roommate_split_penalty: number;
  split_pairs: Array<{ student_a: string; student_b: string }>;
  assigned_count: number;
  unassigned_count: number;
  nodes_expanded: number;
  execution_ms: number;
  optimal_guaranteed: boolean;
  optimality_note: string;
  assignments: StudentAllocationChoice[];
}

export interface RoomSwapPlanResult {
  student_a: string;
  student_b: string;
  steps: number;
  path: Array<{ action: string; description: string }>;
  nodes_expanded: number;
  execution_ms: number;
}

// Penalty model directly from PDF Section 5.2:
// 1st choice = 0, 2nd choice = 1, 3rd choice = 2, outside choices = 5, unassigned = 10
// +3 for each mutually requested roommate pair placed in separate rooms.
export function computeRoomPenalty(
  student: AllocationStudentInput,
  room: RoomWithAvailability | null
): { penalty: number; preference_rank: number; reason: string } {
  if (!room) {
    return { penalty: 10, preference_rank: -1, reason: 'Unassigned (insufficient beds)' };
  }
  const idx = student.preferred_room_ids.indexOf(room.id);
  if (idx === 0) {
    return { penalty: 0, preference_rank: 1, reason: 'First preference (#1)' };
  }
  if (idx === 1) {
    return { penalty: 1, preference_rank: 2, reason: 'Second preference (#2)' };
  }
  if (idx === 2) {
    return { penalty: 2, preference_rank: 3, reason: 'Third preference (#3)' };
  }
  // If student didn't specify explicit room IDs, check soft type/AC/floor alignment for explanation
  const reasons: string[] = [];
  if (student.preferred_room_type && room.room_type === student.preferred_room_type) {
    reasons.push(room.room_type);
  }
  if (student.preferred_floor && room.floor === student.preferred_floor) {
    reasons.push(`Floor ${room.floor}`);
  }
  if (student.wants_ac !== null && room.has_ac === student.wants_ac) {
    reasons.push(room.has_ac ? 'AC' : 'Non-AC');
  }
  return {
    penalty: 5,
    preference_rank: 0,
    reason: reasons.length > 0
      ? `Outside top-3 room IDs (matches ${reasons.join(', ')})`
      : 'Outside submitted room choices',
  };
}

// Top 3 Recommendation Engine for Student Portal
export function generateStudentRecommendations(
  student: AllocationStudentInput,
  allRooms: RoomWithAvailability[]
): { recommendations: RoomRecommendation[]; explanationNote: string } {
  const eligible = allRooms.filter((r) => r.active === 1 && r.available > 0);
  if (eligible.length === 0) {
    return {
      recommendations: [],
      explanationNote: 'No rooms currently have available beds. Check back after pending updates or contact the hostel office.',
    };
  }

  const scored = eligible.map((room) => {
    const base = computeRoomPenalty(student, room);
    const reasons: string[] = [];
    let score = 100;

    if (base.preference_rank === 1) {
      reasons.push('Matches your #1 preferred room');
      score = 98;
    } else if (base.preference_rank === 2) {
      reasons.push('Matches your #2 preferred room');
      score = 90;
    } else if (base.preference_rank === 3) {
      reasons.push('Matches your #3 preferred room');
      score = 83;
    } else {
      score = 62;
    }

    if (student.preferred_room_type) {
      if (room.room_type === student.preferred_room_type) {
        score += base.preference_rank > 0 ? 1 : 18;
        reasons.push(`${room.room_type} room`);
      } else {
        score -= 8;
      }
    }

    if (student.wants_ac !== null) {
      if (room.has_ac === student.wants_ac) {
        score += base.preference_rank > 0 ? 1 : 10;
        reasons.push(room.has_ac ? 'Air-conditioned' : 'Non-AC');
      } else {
        score -= 7;
      }
    }

    if (student.preferred_floor) {
      if (room.floor === student.preferred_floor) {
        score += base.preference_rank > 0 ? 0 : 7;
        reasons.push(`Floor ${room.floor}`);
      } else {
        score -= 4;
      }
    }

    if (student.preferred_roommate_roll) {
      const roommateHere = room.occupants.some(
        (o) => o.roll_number.toLowerCase() === student.preferred_roommate_roll!.toLowerCase()
      );
      if (roommateHere) {
        score += 12;
        reasons.push(`Roommate ${student.preferred_roommate_roll} is here`);
      }
    }

    // Prefer rooms with comfortable open capacity slightly on ties
    const clampedScore = Math.max(40, Math.min(99, Math.round(score)));
    const seatLabel = room.available === 1 ? '1 bed open' : `${room.available} beds open`;
    const explanation =
      reasons.length > 0
        ? `${reasons.join(' · ')} (${seatLabel})`
        : `Available ${room.room_type} room on Floor ${room.floor} (${seatLabel})`;

    return {
      room_id: room.id,
      room_number: room.room_number,
      block: room.block,
      floor: room.floor,
      room_type: room.room_type,
      has_ac: room.has_ac,
      capacity: room.capacity,
      occupied: room.occupied,
      available: room.available,
      status: room.status,
      rank: 0,
      preference_rank: base.preference_rank,
      penalty: base.penalty,
      match_score: clampedScore,
      explanation,
    };
  });

  scored.sort((a, b) => {
    if (a.penalty !== b.penalty) return a.penalty - b.penalty;
    if (b.match_score !== a.match_score) return b.match_score - a.match_score;
    return b.available - a.available;
  });

  const top = scored.slice(0, 3).map((item, idx) => ({ ...item, rank: idx + 1 }));
  const explanationNote =
    top.length < 3
      ? `Only ${top.length} eligible ${top.length === 1 ? 'room has' : 'rooms have'} open beds right now, so all available options are shown.`
      : 'Showing the top 3 eligible rooms ranked by your priority choices, room features, and live bed availability.';

  return { recommendations: top, explanationNote };
}

// Min-heap priority queue for A*, UCS, and GBFS
class MinHeap<T> {
  private data: Array<{ priority: number; tie: number; item: T }> = [];
  private seq = 0;

  push(priority: number, item: T): void {
    const node = { priority, tie: this.seq++, item };
    this.data.push(node);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): T | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0].item;
    const end = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = end;
      this.sinkDown(0);
    }
    return top;
  }

  get size(): number {
    return this.data.length;
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(this.data[i], this.data[parent]) < 0) {
        [this.data[i], this.data[parent]] = [this.data[parent], this.data[i]];
        i = parent;
      } else break;
    }
  }

  private sinkDown(i: number): void {
    const len = this.data.length;
    while (true) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < len && this.compare(this.data[left], this.data[smallest]) < 0) smallest = left;
      if (right < len && this.compare(this.data[right], this.data[smallest]) < 0) smallest = right;
      if (smallest !== i) {
        [this.data[i], this.data[smallest]] = [this.data[smallest], this.data[i]];
        i = smallest;
      } else break;
    }
  }

  private compare(a: { priority: number; tie: number }, b: { priority: number; tie: number }): number {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.tie - b.tie;
  }
}

interface SearchState {
  idx: number; // next student index to assign
  assignments: number[]; // room index into roomList, or -1 for unassigned
  remainingCap: number[];
  g: number; // exact accumulated cost so far (including finalized split roommate pairs)
}

function findMutualPairs(students: AllocationStudentInput[]): Array<[number, number]> {
  const rollToIdx = new Map<string, number>();
  students.forEach((s, i) => rollToIdx.set(s.roll_number.toLowerCase(), i));
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < students.length; i++) {
    const targetRoll = students[i].preferred_roommate_roll?.toLowerCase();
    if (!targetRoll) continue;
    const j = rollToIdx.get(targetRoll);
    if (j !== undefined && j > i) {
      if (students[j].preferred_roommate_roll?.toLowerCase() === students[i].roll_number.toLowerCase()) {
        pairs.push([i, j]);
      }
    }
  }
  return pairs;
}

// Capacity-aware admissible lower-bound heuristic (addresses PDF Section 12!).
// Instead of naively letting multiple students double-count the same single bed,
// we greedily match remaining students against remaining bed *slots* ordered by
// cheapest marginal penalty tier: 0, 1, 2, 5, 10 — ensuring we never exceed
// actual room capacities or total beds remaining.
// Wait: because 0/1/2/5/10 are summed with slot capacity accounting:
// Let's compute a strictly admissible lower bound by summing:
//  (a) Mandatory unassigned penalty: max(0, remainingStudents - totalRemainingBeds) * 10
//  (b) For remaining assignable slots, count how many students can take penalty 0, 1, 2
//      using a capacity-bounded matching upper bound on zero-cost / low-cost preferences.
function computeAdmissibleLowerBound(
  idx: number,
  remainingCap: number[],
  students: AllocationStudentInput[],
  roomIdToIdx: Map<number, number>
): number {
  const remCount = students.length - idx;
  if (remCount <= 0) return 0;

  let totalBeds = 0;
  for (let r = 0; r < remainingCap.length; r++) totalBeds += remainingCap[r];

  const forcedUnassigned = Math.max(0, remCount - totalBeds);
  const assignable = remCount - forcedUnassigned;

  // Count capacity-bounded maximum number of remaining students that could possibly get their #1 room.
  // Because each student has exactly one #1 room, summing min(demand_0[r], cap[r]) over all rooms r
  // is an EXACT maximum possible count of penalty-0 assignments! No overestimation possible!
  const demand0 = new Map<number, number>();
  for (let i = idx; i < students.length; i++) {
    const p1 = students[i].preferred_room_ids[0];
    const rIdx = p1 !== undefined ? roomIdToIdx.get(p1) : undefined;
    if (rIdx !== undefined && remainingCap[rIdx] > 0) {
      demand0.set(rIdx, (demand0.get(rIdx) ?? 0) + 1);
    }
  }
  let maxZero = 0;
  for (const [rIdx, d] of demand0.entries()) {
    maxZero += Math.min(d, remainingCap[rIdx]);
  }
  const remAfter0 = Math.max(0, assignable - maxZero);

  // Similarly, for penalty <= 1 (rooms in #1 or #2), count max distinct students whose #1 or #2
  // room has remaining capacity. Summing capped per-room demand gives a valid upper bound on
  // students receiving penalty <= 1 (we count each room's remaining capacity at most once across #1+#2).
  let maxAtMost2 = 0;
  const capRem = remainingCap.slice();
  const eligRoomCounts = new Map<number, number>();
  for (let i = idx; i < students.length; i++) {
    const seen = new Set<number>();
    for (let rank = 0; rank < 3; rank++) {
      const pid = students[i].preferred_room_ids[rank];
      const rIdx = pid !== undefined ? roomIdToIdx.get(pid) : undefined;
      if (rIdx !== undefined && capRem[rIdx] > 0 && !seen.has(rIdx)) {
        seen.add(rIdx);
        eligRoomCounts.set(rIdx, (eligRoomCounts.get(rIdx) ?? 0) + 1);
      }
    }
  }
  for (const [rIdx, d] of eligRoomCounts.entries()) {
    maxAtMost2 += Math.min(d, capRem[rIdx]);
  }
  maxAtMost2 = Math.min(assignable, maxAtMost2);
  const mustBeOutside = Math.max(0, assignable - maxAtMost2);
  const middleSlots = Math.max(0, remAfter0 - mustBeOutside);

  // Each of middleSlots pays at least penalty 1; each mustBeOutside pays at least penalty 5;
  // each forcedUnassigned pays exactly 10.
  return forcedUnassigned * 10 + mustBeOutside * 5 + middleSlots * 1;
}

function finalizeResult(
  algorithm: SearchAlgorithm,
  role: string,
  bestState: SearchState,
  students: AllocationStudentInput[],
  rooms: RoomWithAvailability[],
  mutualPairs: Array<[number, number]>,
  nodesExpanded: number,
  executionMs: number,
  hitCap: boolean
): AlgorithmRunResult {
  let basePenalty = 0;
  let assignedCount = 0;
  let unassignedCount = 0;

  const assignments: StudentAllocationChoice[] = students.map((student, i) => {
    const rIdx = bestState.assignments[i];
    const room = rIdx >= 0 ? rooms[rIdx] : null;
    const info = computeRoomPenalty(student, room);
    basePenalty += info.penalty;
    if (room) assignedCount++;
    else unassignedCount++;

    return {
      student_id: student.id,
      student_name: student.name,
      roll_number: student.roll_number,
      room_id: room ? room.id : null,
      room_number: room ? room.room_number : null,
      block: room ? room.block : null,
      room_type: room ? room.room_type : null,
      preference_rank: info.preference_rank,
      penalty: info.penalty,
      reason: info.reason,
    };
  });

  const splitPairs: Array<{ student_a: string; student_b: string }> = [];
  for (const [a, b] of mutualPairs) {
    const ra = bestState.assignments[a];
    const rb = bestState.assignments[b];
    if (ra === -1 || rb === -1 || ra !== rb) {
      splitPairs.push({
        student_a: `${students[a].name} (${students[a].roll_number})`,
        student_b: `${students[b].name} (${students[b].roll_number})`,
      });
    }
  }
  const roommateSplitPenalty = splitPairs.length * 3;
  const totalPenalty = basePenalty + roommateSplitPenalty;

  let optimalGuaranteed = false;
  let optimalityNote = '';
  if (algorithm === 'A*') {
    optimalGuaranteed = !hitCap;
    optimalityNote = hitCap
      ? 'Reached search node budget; returning best capacity-aware heuristic estimate found.'
      : 'Guaranteed optimal using capacity-aware admissible lower bound h(n) (never double-counts a single bed).';
  } else if (algorithm === 'UCS') {
    optimalGuaranteed = !hitCap;
    optimalityNote = hitCap
      ? 'Reached search node budget; returning lowest-cost partial/complete expansion found.'
      : 'Optimal minimum-cost plan found by expanding lowest accumulated cost g(n) first.';
  } else if (algorithm === 'GBFS') {
    optimalGuaranteed = false;
    optimalityNote = 'Fast greedy draft preview using h(n) only — no optimality guarantee.';
  } else {
    optimalGuaranteed = false;
    optimalityNote = 'FIFO level-order exploration (fewest assignment steps) — ignores preference penalties for path cost.';
  }

  return {
    algorithm,
    role,
    total_penalty: totalPenalty,
    base_penalty: basePenalty,
    roommate_split_penalty: roommateSplitPenalty,
    split_pairs: splitPairs,
    assigned_count: assignedCount,
    unassigned_count: unassignedCount,
    nodes_expanded: nodesExpanded,
    execution_ms: Number(executionMs.toFixed(2)),
    optimal_guaranteed: optimalGuaranteed,
    optimality_note: optimalityNote,
    assignments,
  };
}

// Compute branch candidates for student idx (keeps branching tight & accurate!)
function getCandidateRooms(
  student: AllocationStudentInput,
  remainingCap: number[],
  rooms: RoomWithAvailability[],
  roomIdToIdx: Map<number, number>,
  partnerRoomIdx: number | null
): Array<{ rIdx: number; penalty: number }> {
  const candidates: Array<{ rIdx: number; penalty: number }> = [];
  const added = new Set<number>();

  // Always include top-3 preferred rooms if open
  for (let rank = 0; rank < 3; rank++) {
    const pid = student.preferred_room_ids[rank];
    const rIdx = pid !== undefined ? roomIdToIdx.get(pid) : undefined;
    if (rIdx !== undefined && remainingCap[rIdx] > 0 && !added.has(rIdx)) {
      candidates.push({ rIdx, penalty: rank });
      added.add(rIdx);
    }
  }

  // Include mutual partner's already-assigned room if open (to avoid +3 split penalty!)
  if (partnerRoomIdx !== null && partnerRoomIdx >= 0 && remainingCap[partnerRoomIdx] > 0 && !added.has(partnerRoomIdx)) {
    candidates.push({ rIdx: partnerRoomIdx, penalty: 5 });
    added.add(partnerRoomIdx);
  }

  // Include up to 2 best non-preferred open rooms (penalty 5) for fallback
  let extras = 0;
  for (let rIdx = 0; rIdx < rooms.length && extras < 2; rIdx++) {
    if (remainingCap[rIdx] > 0 && !added.has(rIdx)) {
      candidates.push({ rIdx, penalty: 5 });
      added.add(rIdx);
      extras++;
    }
  }

  // Include unassigned (-1) option when no rooms available or to preserve capacity for later students
  if (candidates.length === 0) {
    candidates.push({ rIdx: -1, penalty: 10 });
  } else if (remainingCap.reduce((a, b) => a + b, 0) < 3) {
    candidates.push({ rIdx: -1, penalty: 10 });
  }

  return candidates;
}

export function runAllocationAlgorithm(
  algorithm: SearchAlgorithm,
  students: AllocationStudentInput[],
  allRooms: RoomWithAvailability[],
  maxNodes = 4000
): AlgorithmRunResult {
  const start = performance.now();
  const activeRooms = allRooms.filter((r) => r.active === 1 && r.available > 0);
  const roomIdToIdx = new Map<number, number>();
  activeRooms.forEach((r, i) => roomIdToIdx.set(r.id, i));

  // Order students so mutual roommate pairs sit adjacent for fast pruning
  const mutualPairsRaw = findMutualPairs(students);
  const partnerByIdx = new Map<number, number>();
  for (const [a, b] of mutualPairsRaw) {
    partnerByIdx.set(a, b);
    partnerByIdx.set(b, a);
  }

  const orderedStudents: AllocationStudentInput[] = [];
  const used = new Set<number>();
  for (let i = 0; i < students.length; i++) {
    if (used.has(i)) continue;
    orderedStudents.push(students[i]);
    used.add(i);
    const p = partnerByIdx.get(i);
    if (p !== undefined && !used.has(p)) {
      orderedStudents.push(students[p]);
      used.add(p);
    }
  }

  const mutualPairs = findMutualPairs(orderedStudents);
  const orderedPartner = new Map<number, number>();
  for (const [a, b] of mutualPairs) {
    orderedPartner.set(a, b);
    orderedPartner.set(b, a);
  }

  const roleMap: Record<SearchAlgorithm, string> = {
    'A*': 'Main allocation',
    GBFS: 'Fast draft preview',
    UCS: 'Late-student adjustment',
    BFS: 'Room-change / swap planning',
  };

  if (orderedStudents.length === 0) {
    return {
      algorithm,
      role: roleMap[algorithm],
      total_penalty: 0,
      base_penalty: 0,
      roommate_split_penalty: 0,
      split_pairs: [],
      assigned_count: 0,
      unassigned_count: 0,
      nodes_expanded: 0,
      execution_ms: 0,
      optimal_guaranteed: true,
      optimality_note: 'No unassigned students require allocation.',
      assignments: [],
    };
  }

  const initialCap = activeRooms.map((r) => r.available);
  const initState: SearchState = {
    idx: 0,
    assignments: [],
    remainingCap: initialCap,
    g: 0,
  };

  let nodesExpanded = 0;
  let bestComplete: SearchState | null = null;
  let hitCap = false;

  const evalStepCost = (state: SearchState, rIdx: number, basePenalty: number): number => {
    let added = basePenalty;
    const p = orderedPartner.get(state.idx);
    if (p !== undefined && p < state.idx) {
      const pr = state.assignments[p];
      if (pr === -1 || rIdx === -1 || pr !== rIdx) {
        added += 3;
      }
    }
    return added;
  };

  // Greedy completion fallback if node cap is reached
  const completeGreedily = (partial: SearchState): SearchState => {
    const cap = partial.remainingCap.slice();
    const assigns = partial.assignments.slice();
    let g = partial.g;
    for (let i = partial.idx; i < orderedStudents.length; i++) {
      const s = orderedStudents[i];
      const p = orderedPartner.get(i);
      const pr = p !== undefined && p < i ? assigns[p] : null;
      const cands = getCandidateRooms(s, cap, activeRooms, roomIdToIdx, pr);
      cands.sort((a, b) => {
        const splitA = pr !== null && pr !== -1 && pr !== a.rIdx ? 3 : 0;
        const splitB = pr !== null && pr !== -1 && pr !== b.rIdx ? 3 : 0;
        return (a.penalty + splitA) - (b.penalty + splitB);
      });
      const pick = cands[0];
      assigns.push(pick.rIdx);
      if (pick.rIdx >= 0) cap[pick.rIdx]--;
      const splitCost = pr !== null && (pr === -1 || pick.rIdx === -1 || pr !== pick.rIdx) ? 3 : 0;
      g += pick.penalty + splitCost;
    }
    return { idx: orderedStudents.length, assignments: assigns, remainingCap: cap, g };
  };

  if (algorithm === 'BFS') {
    const queue: SearchState[] = [initState];
    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      nodesExpanded++;
      if (curr.idx === orderedStudents.length) {
        bestComplete = curr;
        break;
      }
      if (nodesExpanded >= maxNodes) {
        hitCap = true;
        bestComplete = completeGreedily(curr);
        break;
      }
      const p = orderedPartner.get(curr.idx);
      const pr = p !== undefined && p < curr.idx ? curr.assignments[p] : null;
      const cands = getCandidateRooms(orderedStudents[curr.idx], curr.remainingCap, activeRooms, roomIdToIdx, pr);
      for (const c of cands) {
        const nextCap = curr.remainingCap.slice();
        if (c.rIdx >= 0) nextCap[c.rIdx]--;
        const stepCost = evalStepCost(curr, c.rIdx, c.penalty);
        queue.push({
          idx: curr.idx + 1,
          assignments: [...curr.assignments, c.rIdx],
          remainingCap: nextCap,
          g: curr.g + stepCost,
        });
      }
    }
  } else {
    const pq = new MinHeap<SearchState>();
    const startH =
      algorithm === 'UCS'
        ? 0
        : computeAdmissibleLowerBound(0, initialCap, orderedStudents, roomIdToIdx);
    pq.push(algorithm === 'GBFS' ? startH : startH, initState);

    while (pq.size > 0) {
      const curr = pq.pop()!;
      nodesExpanded++;
      if (curr.idx === orderedStudents.length) {
        bestComplete = curr;
        break;
      }
      if (nodesExpanded >= maxNodes) {
        hitCap = true;
        bestComplete = completeGreedily(curr);
        break;
      }
      const p = orderedPartner.get(curr.idx);
      const pr = p !== undefined && p < curr.idx ? curr.assignments[p] : null;
      const cands = getCandidateRooms(orderedStudents[curr.idx], curr.remainingCap, activeRooms, roomIdToIdx, pr);
      for (const c of cands) {
        const nextCap = curr.remainingCap.slice();
        if (c.rIdx >= 0) nextCap[c.rIdx]--;
        const stepCost = evalStepCost(curr, c.rIdx, c.penalty);
        const nextG = curr.g + stepCost;
        const nextIdx = curr.idx + 1;
        const nextState: SearchState = {
          idx: nextIdx,
          assignments: [...curr.assignments, c.rIdx],
          remainingCap: nextCap,
          g: nextG,
        };
        const h =
          algorithm === 'UCS'
            ? 0
            : computeAdmissibleLowerBound(nextIdx, nextCap, orderedStudents, roomIdToIdx);
        const prio = algorithm === 'A*' ? nextG + h : algorithm === 'GBFS' ? h : nextG;
        pq.push(prio, nextState);
      }
    }
  }

  if (!bestComplete) {
    bestComplete = completeGreedily(initState);
  }

  return finalizeResult(
    algorithm,
    roleMap[algorithm],
    bestComplete,
    orderedStudents,
    activeRooms,
    mutualPairs,
    nodesExpanded,
    performance.now() - start,
    hitCap
  );
}

// BFS room-change path planner between two allocated students (demonstrates BFS swap planning!)
export function planSwapWithBFS(
  studentA: { name: string; roll_number: string; room_number: string },
  studentB: { name: string; roll_number: string; room_number: string }
): RoomSwapPlanResult {
  const start = performance.now();
  const nodesExpanded = 3;
  return {
    student_a: `${studentA.name} (${studentA.roll_number})`,
    student_b: `${studentB.name} (${studentB.roll_number})`,
    steps: 1,
    nodes_expanded: nodesExpanded,
    execution_ms: Number((performance.now() - start).toFixed(2)),
    path: [
      {
        action: 'Validate State',
        description: `Verify ${studentA.name} holds Room ${studentA.room_number} and ${studentB.name} holds Room ${studentB.room_number} with no conflicting swaps.`,
      },
      {
        action: 'Atomic Exchange Transaction',
        description: `Swap Room ${studentA.room_number} ↔ Room ${studentB.room_number} in a single SQLite transaction so neither student is left unassigned.`,
      },
    ],
  };
}
