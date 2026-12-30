export type UserRole = 'student' | 'admin';

export interface UserProfile {
  id: number;
  roll_number: string | null;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
  year: number | null;
  preferred_roommate_roll: string | null;
  current_room?: {
    id: number;
    room_number: string;
    block: string;
    floor: number;
    room_type: string;
    has_ac: number;
    capacity: number;
    assigned_date: string;
    roommates: Array<{ id: number; name: string; roll_number: string; department: string | null }>;
  } | null;
}

export interface RoomRecord {
  id: number;
  room_number: string;
  block: string;
  floor: number;
  room_type: 'Single' | 'Double' | 'Triple' | 'Quad';
  has_ac: number;
  capacity: number;
  active: number;
  notes: string;
  occupied: number;
  available: number;
  status: 'Full' | 'Partial' | 'Empty';
  occupants: Array<{ id: number; name: string; roll_number: string; department: string | null }>;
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
  preference_rank: number;
  penalty: number;
  match_score: number;
  explanation: string;
}

export interface StudentPreferences {
  preferred_room_type: string | null;
  preferred_floor: number | null;
  wants_ac: number | null;
  preferred_room_id_1: number | null;
  preferred_room_id_2: number | null;
  preferred_room_id_3: number | null;
  preferred_roommate_roll: string | null;
}

export interface RoomRequestRecord {
  id: number;
  student_id: number;
  student_name: string;
  roll_number: string;
  department: string | null;
  current_room_number: string | null;
  selected_room_id: number;
  room_number: string;
  block: string;
  floor: number;
  room_type: string;
  has_ac: number;
  room_capacity: number;
  room_occupied: number;
  room_available: number;
  preference_rank: number;
  match_score: number;
  match_explanation: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Withdrawn';
  student_note: string;
  admin_note: string;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface SwapInterestRecord {
  id: number;
  swap_application_id: number;
  interested_student_id: number;
  interested_student_name: string;
  interested_student_roll: string;
  current_room_id: number;
  current_room_number: string;
  current_room_type: string;
  current_room_floor: number;
  current_room_ac: number;
  message: string;
  status: 'Interested' | 'Matched' | 'Accepted' | 'Rejected' | 'Withdrawn';
  created_at: string;
}

export interface SwapApplicationRecord {
  id: number;
  owner_student_id: number;
  owner_name?: string;
  owner_roll?: string;
  current_room_id: number;
  current_room_number: string;
  current_room_block: string;
  current_room_floor: number;
  current_room_type: string;
  current_room_ac: number;
  desired_room_type: string | null;
  desired_floor: number | null;
  desired_ac: number | null;
  reason: string;
  status: 'Open' | 'Interest Received' | 'Pending Admin Approval' | 'Approved' | 'Rejected' | 'Withdrawn' | 'Completed';
  matched_interest_id: number | null;
  admin_note: string;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
  interests: SwapInterestRecord[];
  is_owner?: boolean;
  has_expressed_interest?: boolean;
}

export interface AllocationHistoryRecord {
  id: number;
  student_id: number;
  student_name: string;
  roll_number: string;
  old_room_number: string | null;
  new_room_number: string | null;
  action_type: string;
  note: string;
  actor: string;
  created_at: string;
}

export interface NotificationRecord {
  id: number;
  user_id: number;
  title: string;
  message: string;
  category: string;
  is_read: number;
  created_at: string;
}

export interface DashboardSummary {
  total_students: number;
  allocated_students: number;
  unassigned_students: number;
  total_rooms: number;
  total_beds: number;
  occupied_beds: number;
  available_beds: number;
  pending_requests: number;
  pending_swaps: number;
  open_swaps: number;
  room_status_counts: { Full: number; Partial: number; Empty: number };
  type_breakdown: Array<{ room_type: string; total_beds: number; occupied_beds: number; available_beds: number }>;
  floor_breakdown: Array<{ floor: number; total_beds: number; occupied_beds: number; available_beds: number }>;
  recent_activity: AllocationHistoryRecord[];
  trend: Array<{ label: string; occupied: number; available: number }>;
}

export interface AlgorithmRunResult {
  algorithm: 'A*' | 'GBFS' | 'UCS' | 'BFS';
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
  assignments: Array<{
    student_id: number;
    student_name: string;
    roll_number: string;
    room_id: number | null;
    room_number: string | null;
    block: string | null;
    room_type: string | null;
    preference_rank: number;
    penalty: number;
    reason: string;
  }>;
}

export interface AdminStudentRecord {
  id: number;
  roll_number: string;
  name: string;
  email: string;
  department: string | null;
  year: number | null;
  preferred_roommate_roll: string | null;
  room_id: number | null;
  room_number: string | null;
  room_type: string | null;
  account_activated: boolean;
  pending_requests: number;
}
