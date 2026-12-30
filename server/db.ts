import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'hostel.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Password hashing using Node crypto.scrypt with per-user random salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString(); // 12h
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
  ).run(tokenHash, userId, expiresAt);
  return token;
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      roll_number TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL CHECK(role IN ('student', 'admin')),
      department TEXT,
      year INTEGER,
      preferred_roommate_roll TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_number TEXT NOT NULL UNIQUE,
      block TEXT NOT NULL DEFAULT 'Block A',
      floor INTEGER NOT NULL,
      room_type TEXT NOT NULL CHECK(room_type IN ('Single', 'Double', 'Triple', 'Quad')),
      has_ac INTEGER NOT NULL DEFAULT 0 CHECK(has_ac IN (0, 1)),
      capacity INTEGER NOT NULL CHECK(capacity > 0),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL UNIQUE,
      preferred_room_type TEXT,
      preferred_floor INTEGER,
      wants_ac INTEGER,
      preferred_room_id_1 INTEGER,
      preferred_room_id_2 INTEGER,
      preferred_room_id_3 INTEGER,
      preferred_roommate_roll TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (preferred_room_id_1) REFERENCES rooms(id) ON DELETE SET NULL,
      FOREIGN KEY (preferred_room_id_2) REFERENCES rooms(id) ON DELETE SET NULL,
      FOREIGN KEY (preferred_room_id_3) REFERENCES rooms(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      assigned_date TEXT NOT NULL DEFAULT (datetime('now')),
      assigned_by TEXT NOT NULL DEFAULT 'System',
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_active_student_allocation
      ON allocations(student_id) WHERE active = 1;

    CREATE TABLE IF NOT EXISTS room_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      selected_room_id INTEGER NOT NULL,
      preference_rank INTEGER NOT NULL DEFAULT 0,
      match_score INTEGER NOT NULL DEFAULT 0,
      match_explanation TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('Pending', 'Approved', 'Rejected', 'Withdrawn')) DEFAULT 'Pending',
      student_note TEXT DEFAULT '',
      admin_note TEXT DEFAULT '',
      decided_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (selected_room_id) REFERENCES rooms(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS swap_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_student_id INTEGER NOT NULL,
      current_room_id INTEGER NOT NULL,
      desired_room_type TEXT,
      desired_floor INTEGER,
      desired_ac INTEGER,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('Open', 'Interest Received', 'Pending Admin Approval', 'Approved', 'Rejected', 'Withdrawn', 'Completed')) DEFAULT 'Open',
      matched_interest_id INTEGER,
      admin_note TEXT DEFAULT '',
      decided_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT,
      FOREIGN KEY (owner_student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (current_room_id) REFERENCES rooms(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS swap_interests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      swap_application_id INTEGER NOT NULL,
      interested_student_id INTEGER NOT NULL,
      current_room_id INTEGER NOT NULL,
      message TEXT DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('Interested', 'Matched', 'Accepted', 'Rejected', 'Withdrawn')) DEFAULT 'Interested',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (swap_application_id) REFERENCES swap_applications(id) ON DELETE CASCADE,
      FOREIGN KEY (interested_student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (current_room_id) REFERENCES rooms(id) ON DELETE RESTRICT,
      UNIQUE(swap_application_id, interested_student_id)
    );

    CREATE TABLE IF NOT EXISTS swap_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      swap_application_id INTEGER NOT NULL,
      student_a_id INTEGER NOT NULL,
      student_a_old_room_id INTEGER NOT NULL,
      student_a_new_room_id INTEGER NOT NULL,
      student_b_id INTEGER NOT NULL,
      student_b_old_room_id INTEGER NOT NULL,
      student_b_new_room_id INTEGER NOT NULL,
      decision TEXT NOT NULL,
      admin_note TEXT DEFAULT '',
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_a_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (student_b_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS allocation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      old_room_id INTEGER,
      new_room_id INTEGER,
      action_type TEXT NOT NULL,
      note TEXT DEFAULT '',
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (old_room_id) REFERENCES rooms(id) ON DELETE SET NULL,
      FOREIGN KEY (new_room_id) REFERENCES rooms(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0 CHECK(is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const roomCount = (db.prepare('SELECT COUNT(*) as c FROM rooms').get() as { c: number }).c;
  if (roomCount > 0) {
    return;
  }

  const insertRoom = db.prepare(`
    INSERT INTO rooms (room_number, block, floor, room_type, has_ac, capacity, active, notes)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const seedRooms: Array<[string, string, number, string, number, number, string]> = [
    // Block A — Ground Floor (matches PDF spec example cards 101/102/103!)
    ['101', 'Block A', 1, 'Quad', 0, 4, 'Standard quad near courtyard entrance'],
    ['102', 'Block A', 1, 'Quad', 1, 4, 'AC quad with dual study alcoves'],
    ['103', 'Block A', 1, 'Triple', 0, 3, 'Bright corner triple overlooking lawn'],
    ['104', 'Block A', 1, 'Double', 1, 2, 'Quiet AC double near reading lounge'],
    ['105', 'Block A', 1, 'Single', 1, 1, 'Single study suite with balcony'],
    ['106', 'Block A', 1, 'Double', 0, 2, 'Cross-ventilated double room'],
    // Block A — Second Floor
    ['201', 'Block A', 2, 'Double', 1, 2, 'AC double facing east garden'],
    ['202', 'Block A', 2, 'Triple', 1, 3, 'Spacious AC triple with wardrobes'],
    ['203', 'Block A', 2, 'Single', 0, 1, 'Compact quiet single room'],
    ['204', 'Block A', 2, 'Quad', 0, 4, 'Ventilated quad near stair landing'],
    ['205', 'Block A', 2, 'Double', 1, 2, 'Renovated AC double suite'],
    ['206', 'Block A', 2, 'Double', 0, 2, 'Standard double with desk lamps'],
    ['207', 'Block A', 2, 'Triple', 0, 3, 'West-wing triple near common room'],
    ['208', 'Block A', 2, 'Triple', 1, 3, 'AC triple with overhead shelving'],
    // Block B — Third Floor
    ['301', 'Block B', 3, 'Single', 1, 1, 'Senior quiet wing AC single'],
    ['302', 'Block B', 3, 'Double', 1, 2, 'Top-floor AC double with wide windows'],
    ['303', 'Block B', 3, 'Double', 0, 2, 'Airy top-floor standard double'],
    ['304', 'Block B', 3, 'Triple', 0, 3, 'Corner triple with mountain breeze'],
  ];

  const tx = db.transaction(() => {
    for (const r of seedRooms) {
      insertRoom.run(...r);
    }

    const roomIdByNo = new Map<string, number>();
    const allRooms = db.prepare('SELECT id, room_number FROM rooms').all() as Array<{ id: number; room_number: string }>;
    for (const r of allRooms) roomIdByNo.set(r.room_number, r.id);

    const insertStudent = db.prepare(`
      INSERT INTO users (roll_number, name, email, password_hash, role, department, year, preferred_roommate_roll)
      VALUES (?, ?, ?, NULL, 'student', ?, ?, ?)
    `);

    const studentsSeed: Array<[string, string, string, string, number, string | null]> = [
      ['CS-2301', 'Ali Khan', 'ali.khan@hostel.edu', 'Computer Science', 3, 'CS-2304'],
      ['CS-2302', 'Sara Ahmed', 'sara.ahmed@hostel.edu', 'Software Engineering', 2, null],
      ['CS-2303', 'Usman Ali', 'usman.ali@hostel.edu', 'Data Science', 2, 'CS-2309'],
      ['CS-2304', 'Ahmed Raza', 'ahmed.raza@hostel.edu', 'Computer Science', 3, 'CS-2301'],
      ['EE-2305', 'Bilal Tariq', 'bilal.tariq@hostel.edu', 'Electrical Eng.', 3, null],
      ['CS-2306', 'Hamza Siddiqui', 'hamza.siddiqui@hostel.edu', 'Computer Science', 2, null],
      ['ME-2307', 'Zainab Malik', 'zainab.malik@hostel.edu', 'Mechanical Eng.', 4, null],
      ['DS-2308', 'Ayesha Noor', 'ayesha.noor@hostel.edu', 'Data Science', 3, null],
      ['CS-2309', 'Omar Farooq', 'omar.farooq@hostel.edu', 'Data Science', 2, 'CS-2303'],
      ['SE-2310', 'Hassan Javed', 'hassan.javed@hostel.edu', 'Software Engineering', 1, null],
      ['CS-2311', 'Mariam Iqbal', 'mariam.iqbal@hostel.edu', 'Artificial Intelligence', 3, null],
      ['EE-2312', 'Saad Mahmood', 'saad.mahmood@hostel.edu', 'Electrical Eng.', 2, null],
      ['CE-2313', 'Nadia Hussain', 'nadia.hussain@hostel.edu', 'Civil Engineering', 1, null],
      ['AI-2314', 'Tariq Aziz', 'tariq.aziz@hostel.edu', 'Artificial Intelligence', 4, null],
      ['CS-2315', 'Fatima Zahra', 'fatima.zahra@hostel.edu', 'Computer Science', 2, 'AI-2316'],
      ['AI-2316', 'Hira Salman', 'hira.salman@hostel.edu', 'Artificial Intelligence', 2, 'CS-2315'],
      ['SE-2317', 'Danish Qureshi', 'danish.qureshi@hostel.edu', 'Software Engineering', 3, null],
      ['ME-2318', 'Kanza Rashid', 'kanza.rashid@hostel.edu', 'Mechanical Eng.', 2, null],
      ['DS-2319', 'Adeel Shah', 'adeel.shah@hostel.edu', 'Data Science', 1, null],
      ['CS-2320', 'Maha Khalid', 'maha.khalid@hostel.edu', 'Computer Science', 3, null],
      ['EE-2321', 'Kamran Yousuf', 'kamran.yousuf@hostel.edu', 'Electrical Eng.', 4, null],
      ['AI-2322', 'Amina Bashir', 'amina.bashir@hostel.edu', 'Artificial Intelligence', 1, null],
      ['SE-2323', 'Faisal Mehmood', 'faisal.mehmood@hostel.edu', 'Software Engineering', 2, null],
      ['CS-2324', 'Rida Akhtar', 'rida.akhtar@hostel.edu', 'Computer Science', 1, null],
      ['CE-2325', 'Junaid Aslam', 'junaid.aslam@hostel.edu', 'Civil Engineering', 3, null],
      ['DS-2326', 'Sana Pervez', 'sana.pervez@hostel.edu', 'Data Science', 2, null],
      ['AI-2327', 'Imran Latif', 'imran.latif@hostel.edu', 'Artificial Intelligence', 3, null],
      ['EE-2328', 'Taha Nawaz', 'taha.nawaz@hostel.edu', 'Electrical Eng.', 2, null],
    ];

    const studentIdByRoll = new Map<string, number>();
    for (const s of studentsSeed) {
      const info = insertStudent.run(...s);
      studentIdByRoll.set(s[0], Number(info.lastInsertRowid));
    }

    const insertAlloc = db.prepare(`
      INSERT INTO allocations (student_id, room_id, active, assigned_date, assigned_by)
      VALUES (?, ?, 1, datetime('now', ?), ?)
    `);
    const insertHistory = db.prepare(`
      INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor, created_at)
      VALUES (?, NULL, ?, 'Initial Allocation', ?, 'Hostel Office', datetime('now', ?))
    `);

    // Allocate rooms cleanly so 101 = 4/4 Full, 102 = 3/4 Partial, 103 = 0/3 Empty (exact PDF example!)
    const initialAllocations: Array<[string, string, string]> = [
      // Room 101: 4 / 4 Full
      ['CS-2301', '101', '-14 days'],
      ['EE-2305', '101', '-13 days'],
      ['CS-2306', '101', '-13 days'],
      ['SE-2310', '101', '-12 days'],
      // Room 102: 3 / 4 Partial (1 seat left)
      ['CS-2304', '102', '-11 days'],
      ['EE-2312', '102', '-11 days'],
      ['SE-2317', '102', '-10 days'],
      // Room 104: 2 / 2 Full
      ['ME-2307', '104', '-9 days'],
      ['DS-2308', '104', '-9 days'],
      // Room 105: 1 / 1 Full
      ['AI-2314', '105', '-8 days'],
      // Room 106: 1 / 2 Partial
      ['CE-2313', '106', '-8 days'],
      // Room 201: 1 / 2 Partial
      ['CS-2311', '201', '-7 days'],
      // Room 202: 2 / 3 Partial
      ['CS-2320', '202', '-6 days'],
      ['ME-2318', '202', '-6 days'],
      // Room 204: 2 / 4 Partial
      ['EE-2321', '204', '-5 days'],
      ['CE-2325', '204', '-5 days'],
      // Room 208: 1 / 3 Partial
      ['SE-2323', '208', '-4 days'],
      // Room 301: 1 / 1 Full
      ['DS-2326', '301', '-3 days'],
      // Room 302: 1 / 2 Partial
      ['AI-2327', '302', '-2 days'],
      // Remaining students are unassigned so AI allocation & student requests have rich live data!
      // Unassigned: CS-2302 (Sara), CS-2303 (Usman), CS-2309 (Omar), CS-2315 (Fatima),
      // AI-2316 (Hira), DS-2319 (Adeel), AI-2322 (Amina), CS-2324 (Rida), EE-2328 (Taha)
    ];

    for (const [roll, roomNo, offset] of initialAllocations) {
      const sid = studentIdByRoll.get(roll)!;
      const rid = roomIdByNo.get(roomNo)!;
      insertAlloc.run(sid, rid, offset, 'Hostel Office');
      insertHistory.run(sid, rid, `Assigned to Room ${roomNo} during semester onboarding`, offset);
    }

    // Seed preferences for unassigned students so AI Allocation comparison is immediately rich!
    const insertPref = db.prepare(`
      INSERT INTO preferences (student_id, preferred_room_type, preferred_floor, wants_ac, preferred_room_id_1, preferred_room_id_2, preferred_room_id_3, preferred_roommate_roll)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const prefsSeed: Array<[string, string, number | null, number, string, string, string, string | null]> = [
      ['CS-2302', 'Double', 2, 1, '205', '201', '202', null],
      ['CS-2303', 'Triple', 2, 1, '208', '202', '207', 'CS-2309'],
      ['CS-2309', 'Triple', 2, 1, '208', '202', '207', 'CS-2303'],
      ['CS-2315', 'Double', 2, 1, '205', '201', '302', 'AI-2316'],
      ['AI-2316', 'Double', 2, 1, '205', '201', '302', 'CS-2315'],
      ['DS-2319', 'Triple', 1, 0, '103', '207', '304', null],
      ['AI-2322', 'Single', 2, 0, '203', '201', '206', null],
      ['CS-2324', 'Double', 1, 0, '106', '206', '303', null],
      ['EE-2328', 'Quad', 1, 1, '102', '204', '208', null],
    ];

    for (const [roll, type, floor, ac, p1, p2, p3, roommate] of prefsSeed) {
      insertPref.run(
        studentIdByRoll.get(roll)!,
        type,
        floor,
        ac,
        roomIdByNo.get(p1)!,
        roomIdByNo.get(p2)!,
        roomIdByNo.get(p3)!,
        roommate
      );
    }

    // Seed pending room requests
    const insertReq = db.prepare(`
      INSERT INTO room_requests (student_id, selected_room_id, preference_rank, match_score, match_explanation, status, student_note, created_at)
      VALUES (?, ?, ?, ?, ?, 'Pending', ?, datetime('now', ?))
    `);
    insertReq.run(
      studentIdByRoll.get('CS-2302')!,
      roomIdByNo.get('202')!,
      2,
      88,
      'Matches Floor 2 and AC preference; 1 bed currently open.',
      'Prefer quiet study floor near lab wing.',
      '-1 days'
    );
    insertReq.run(
      studentIdByRoll.get('CS-2303')!,
      roomIdByNo.get('208')!,
      1,
      95,
      'Top preference (#1): Triple AC on Floor 2 with 2 beds open.',
      'Requesting room alongside Omar Farooq (CS-2309).',
      '-18 hours'
    );
    insertReq.run(
      studentIdByRoll.get('DS-2319')!,
      roomIdByNo.get('103')!,
      1,
      92,
      'Top preference (#1): Empty Ground Floor Triple overlooking lawn.',
      'First-year student preferring ground floor access.',
      '-6 hours'
    );

    // Seed a matched swap proposal (Ali Khan in 101 ↔ Ahmed Raza in 102) waiting for admin approval!
    const insertSwap = db.prepare(`
      INSERT INTO swap_applications (owner_student_id, current_room_id, desired_room_type, desired_floor, desired_ac, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    const swap1Info = insertSwap.run(
      studentIdByRoll.get('CS-2301')!,
      roomIdByNo.get('101')!,
      'Quad',
      1,
      1,
      'Would like to move to an AC room on Floor 1 closer to my project partner.',
      'Pending Admin Approval',
      '-2 days'
    );
    const swap1Id = Number(swap1Info.lastInsertRowid);
    const intInfo = db.prepare(`
      INSERT INTO swap_interests (swap_application_id, interested_student_id, current_room_id, message, status, created_at)
      VALUES (?, ?, ?, ?, 'Matched', datetime('now', '-1 days'))
    `).run(
      swap1Id,
      studentIdByRoll.get('CS-2304')!,
      roomIdByNo.get('102')!,
      'Happy to exchange — I prefer non-AC courtyard side Room 101.'
    );
    db.prepare('UPDATE swap_applications SET matched_interest_id = ? WHERE id = ?').run(
      Number(intInfo.lastInsertRowid),
      swap1Id
    );

    // Seed an Open swap application for students to browse & express interest
    insertSwap.run(
      studentIdByRoll.get('CE-2313')!,
      roomIdByNo.get('106')!,
      'Double',
      2,
      1,
      'Seeking an AC Double on Floor 2 or 3 for quieter exam prep.',
      'Open',
      '-14 hours'
    );

    // Seed welcoming notifications
    const insertNotif = db.prepare(`
      INSERT INTO notifications (user_id, title, message, category, created_at)
      VALUES (?, ?, ?, ?, datetime('now', ?))
    `);
    insertNotif.run(
      studentIdByRoll.get('CS-2301')!,
      'Swap Proposal Sent for Admin Approval',
      'Your matched swap between Room 101 and Room 102 is pending administrator review. Your current room remains unchanged until approved.',
      'info',
      '-1 days'
    );
    insertNotif.run(
      studentIdByRoll.get('CS-2302')!,
      'Room Request Submitted',
      'Your request for Room 202 is currently Pending admin review.',
      'info',
      '-1 days'
    );
  });

  tx();
}

export interface RoomWithAvailability {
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

export function getRoomsWithAvailability(includeInactive = false): RoomWithAvailability[] {
  const rooms = db.prepare(
    includeInactive
      ? 'SELECT * FROM rooms ORDER BY block, floor, room_number'
      : 'SELECT * FROM rooms WHERE active = 1 ORDER BY block, floor, room_number'
  ).all() as Array<{
    id: number;
    room_number: string;
    block: string;
    floor: number;
    room_type: 'Single' | 'Double' | 'Triple' | 'Quad';
    has_ac: number;
    capacity: number;
    active: number;
    notes: string;
  }>;

  const allocRows = db.prepare(`
    SELECT a.room_id, u.id, u.name, u.roll_number, u.department
    FROM allocations a
    JOIN users u ON u.id = a.student_id
    WHERE a.active = 1
    ORDER BY u.name
  `).all() as Array<{
    room_id: number;
    id: number;
    name: string;
    roll_number: string;
    department: string | null;
  }>;

  const occMap = new Map<number, Array<{ id: number; name: string; roll_number: string; department: string | null }>>();
  for (const row of allocRows) {
    if (!occMap.has(row.room_id)) occMap.set(row.room_id, []);
    occMap.get(row.room_id)!.push({
      id: row.id,
      name: row.name,
      roll_number: row.roll_number,
      department: row.department,
    });
  }

  return rooms.map((r) => {
    const occupants = occMap.get(r.id) ?? [];
    const occupied = occupants.length;
    const available = Math.max(0, r.capacity - occupied);
    const status: 'Full' | 'Partial' | 'Empty' =
      occupied === 0 ? 'Empty' : available === 0 ? 'Full' : 'Partial';
    return {
      ...r,
      occupied,
      available,
      status,
      occupants,
    };
  });
}

export function isAdminConfigured(): { configured: boolean; viaEnv: boolean; hasDbAdmin: boolean } {
  const envPass = process.env.ADMIN_PASSWORD?.trim() ?? '';
  const viaEnv = envPass.length > 0;
  const adminRow = db.prepare("SELECT id, password_hash FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1").get() as
    | { id: number; password_hash: string }
    | undefined;
  const hasDbAdmin = Boolean(adminRow);
  return { configured: viaEnv || hasDbAdmin, viaEnv, hasDbAdmin };
}
