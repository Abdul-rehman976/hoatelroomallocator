import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import {
  db,
  createSession,
  getRoomsWithAvailability,
  hashPassword,
  hashToken,
  isAdminConfigured,
  verifyPassword,
} from './db.ts';
import {
  generateStudentRecommendations,
  planSwapWithBFS,
  runAllocationAlgorithm,
  type AllocationStudentInput,
  type SearchAlgorithm,
} from './aiSearch.ts';

interface AuthUser {
  id: number;
  roll_number: string | null;
  name: string;
  email: string;
  role: 'student' | 'admin';
  department: string | null;
  year: number | null;
  preferred_roommate_roll: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      tokenHash?: string;
    }
  }
}

export const apiRouter = express.Router();

// Safe CSV cell escaping (prevents formula injection in Excel/Sheets)
function csvEscape(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getBearerUser(req: Request): { user: AuthUser; tokenHash: string } | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const tokenHash = hashToken(token);
  const row = db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.email, u.role, u.department, u.year, u.preferred_roommate_roll, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as (AuthUser & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const { expires_at: _exp, ...user } = row;
  return { user, tokenHash };
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const result = getBearerUser(req);
  if (!result) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = result.user;
  req.tokenHash = result.tokenHash;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const result = getBearerUser(req);
  if (!result) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (result.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.user = result.user;
  req.tokenHash = result.tokenHash;
  next();
}

function buildUserProfile(user: AuthUser) {
  let current_room = null;
  if (user.role === 'student') {
    const alloc = db.prepare(`
      SELECT r.id, r.room_number, r.block, r.floor, r.room_type, r.has_ac, r.capacity, a.assigned_date
      FROM allocations a
      JOIN rooms r ON r.id = a.room_id
      WHERE a.student_id = ? AND a.active = 1
      LIMIT 1
    `).get(user.id) as {
      id: number;
      room_number: string;
      block: string;
      floor: number;
      room_type: string;
      has_ac: number;
      capacity: number;
      assigned_date: string;
    } | undefined;

    if (alloc) {
      const roommates = db.prepare(`
        SELECT u.id, u.name, u.roll_number, u.department
        FROM allocations a
        JOIN users u ON u.id = a.student_id
        WHERE a.room_id = ? AND a.active = 1 AND u.id != ?
        ORDER BY u.name
      `).all(alloc.id, user.id) as Array<{ id: number; name: string; roll_number: string; department: string | null }>;
      current_room = { ...alloc, roommates };
    }
  }
  return { ...user, current_room };
}

function createNotification(userId: number, title: string, message: string, category: 'info' | 'success' | 'warning' | 'error' = 'info'): void {
  db.prepare(
    'INSERT INTO notifications (user_id, title, message, category) VALUES (?, ?, ?, ?)'
  ).run(userId, title, message, category);
}

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

apiRouter.get('/auth/status', (_req, res) => {
  const status = isAdminConfigured();
  const envEmail = process.env.ADMIN_EMAIL?.trim() || 'admin@hostel.edu';
  const unclaimedStudents = db.prepare(`
    SELECT roll_number, name, department,
      CASE WHEN EXISTS (SELECT 1 FROM allocations a WHERE a.student_id = users.id AND a.active = 1) THEN 1 ELSE 0 END AS is_allocated
    FROM users
    WHERE role = 'student' AND password_hash IS NULL
    ORDER BY id ASC
    LIMIT 12
  `).all() as Array<{ roll_number: string; name: string; department: string | null; is_allocated: number }>;

  res.json({
    adminConfigured: status.configured,
    adminViaEnv: status.viaEnv,
    adminHintEmail: status.viaEnv ? envEmail : undefined,
    unclaimedStudents,
  });
});

apiRouter.post('/auth/setup-admin', (req, res) => {
  const name = String(req.body?.name ?? 'Hostel Warden').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid admin email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
    return;
  }

  try {
    const tokenAndUser = db.transaction(() => {
      const status = isAdminConfigured();
      if (status.configured) {
        throw Object.assign(new Error('Administrator account is already configured.'), { status: 409 });
      }
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        throw Object.assign(new Error('That email address is already registered.'), { status: 409 });
      }
      const hash = hashPassword(password);
      const info = db.prepare(
        "INSERT INTO users (roll_number, name, email, password_hash, role, department) VALUES (NULL, ?, ?, ?, 'admin', 'Hostel Administration')"
      ).run(name || 'Hostel Warden', email, hash);
      const userId = Number(info.lastInsertRowid);
      const user = db.prepare(
        'SELECT id, roll_number, name, email, role, department, year, preferred_roommate_roll FROM users WHERE id = ?'
      ).get(userId) as AuthUser;
      const token = createSession(userId);
      return { token, user };
    })();

    res.status(201).json({
      token: tokenAndUser.token,
      user: buildUserProfile(tokenAndUser.user),
    });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not configure admin account.' });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  const identifier = String(req.body?.identifier ?? req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!identifier || !password) {
    res.status(400).json({ error: 'Please enter your email or roll number and password.' });
    return;
  }

  // Check if process.env ADMIN_PASSWORD override applies
  const envPass = process.env.ADMIN_PASSWORD?.trim() ?? '';
  const envEmail = (process.env.ADMIN_EMAIL?.trim() || 'admin@hostel.edu').toLowerCase();
  if (envPass.length > 0 && identifier === envEmail) {
    if (constantTimeStringEqual(password, envPass)) {
      let adminUser = db.prepare(
        "SELECT id, roll_number, name, email, role, department, year, preferred_roommate_roll FROM users WHERE email = ? AND role = 'admin'"
      ).get(envEmail) as AuthUser | undefined;
      if (!adminUser) {
        const info = db.prepare(
          "INSERT INTO users (roll_number, name, email, password_hash, role, department) VALUES (NULL, 'Hostel Administrator', ?, NULL, 'admin', 'Hostel Administration')"
        ).run(envEmail);
        adminUser = db.prepare(
          'SELECT id, roll_number, name, email, role, department, year, preferred_roommate_roll FROM users WHERE id = ?'
        ).get(Number(info.lastInsertRowid)) as AuthUser;
      }
      const token = createSession(adminUser.id);
      res.json({ token, user: buildUserProfile(adminUser) });
      return;
    }
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const userRow = db.prepare(`
    SELECT id, roll_number, name, email, password_hash, role, department, year, preferred_roommate_roll
    FROM users
    WHERE lower(email) = ? OR lower(roll_number) = ?
    LIMIT 1
  `).get(identifier, identifier) as (AuthUser & { password_hash: string | null }) | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Account not found. Check your email or roll number.' });
    return;
  }

  if (!userRow.password_hash) {
    res.status(403).json({
      error: 'This student profile has not been activated yet. Use "Activate Profile" to set a password first.',
      needsActivation: true,
      roll_number: userRow.roll_number,
    });
    return;
  }

  if (!verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Incorrect password.' });
    return;
  }

  const { password_hash: _ph, ...user } = userRow;
  const token = createSession(user.id);
  res.json({ token, user: buildUserProfile(user) });
});

apiRouter.post('/auth/claim-student', (req, res) => {
  const rollNumber = String(req.body?.roll_number ?? '').trim().toUpperCase();
  const password = String(req.body?.password ?? '');
  if (!rollNumber) {
    res.status(400).json({ error: 'Please select a student roll number.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const result = db.transaction(() => {
      const student = db.prepare(
        "SELECT id, roll_number, name, email, password_hash, role, department, year, preferred_roommate_roll FROM users WHERE upper(roll_number) = ? AND role = 'student'"
      ).get(rollNumber) as (AuthUser & { password_hash: string | null }) | undefined;
      if (!student) {
        throw Object.assign(new Error('Student roll number not found.'), { status: 404 });
      }
      if (student.password_hash) {
        throw Object.assign(new Error('This student account is already activated. Please sign in with your password.'), { status: 409 });
      }
      const hash = hashPassword(password);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, student.id);
      const { password_hash: _ph, ...user } = student;
      const token = createSession(student.id);
      return { token, user };
    })();

    res.json({ token: result.token, user: buildUserProfile(result.user) });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not activate profile.' });
  }
});

apiRouter.post('/auth/register-student', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const rollNumber = String(req.body?.roll_number ?? '').trim().toUpperCase();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const department = String(req.body?.department ?? 'Computer Science').trim();
  const year = Math.min(6, Math.max(1, Number(req.body?.year) || 1));
  const password = String(req.body?.password ?? '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!rollNumber || rollNumber.length < 3) {
    res.status(400).json({ error: 'Please enter a valid roll number (e.g., CS-2401).' });
    return;
  }
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid university email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const dup = db.prepare('SELECT id FROM users WHERE lower(email) = ? OR upper(roll_number) = ?').get(email, rollNumber);
    if (dup) {
      res.status(409).json({ error: 'An account with this email or roll number already exists.' });
      return;
    }
    const hash = hashPassword(password);
    const info = db.prepare(`
      INSERT INTO users (roll_number, name, email, password_hash, role, department, year)
      VALUES (?, ?, ?, ?, 'student', ?, ?)
    `).run(rollNumber, name, email, hash, department, year);
    const userId = Number(info.lastInsertRowid);
    const user = db.prepare(
      'SELECT id, roll_number, name, email, role, department, year, preferred_roommate_roll FROM users WHERE id = ?'
    ).get(userId) as AuthUser;
    createNotification(
      userId,
      'Welcome to Hostel Room Allocator',
      'Browse live room availability and submit your preferences to receive top-3 room recommendations.',
      'info'
    );
    const token = createSession(userId);
    res.status(201).json({ token, user: buildUserProfile(user) });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Registration failed. Please check your details.' });
  }
});

apiRouter.post('/auth/logout', requireAuth, (req, res) => {
  if (req.tokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  }
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: buildUserProfile(req.user!) });
});

// ==========================================
// SHARED / LIVE AVAILABILITY ROUTES
// ==========================================

apiRouter.get('/rooms', requireAuth, (_req, res) => {
  const rooms = getRoomsWithAvailability(false);
  const summary = {
    total_rooms: rooms.length,
    total_beds: rooms.reduce((s, r) => s + r.capacity, 0),
    occupied_beds: rooms.reduce((s, r) => s + r.occupied, 0),
    available_beds: rooms.reduce((s, r) => s + r.available, 0),
    full_rooms: rooms.filter((r) => r.status === 'Full').length,
    partial_rooms: rooms.filter((r) => r.status === 'Partial').length,
    empty_rooms: rooms.filter((r) => r.status === 'Empty').length,
  };
  // Strip private student details for non-admin users while keeping room capacity/status accurate
  const sanitized = _req.user!.role === 'admin'
    ? rooms
    : rooms.map((r) => ({
        ...r,
        occupants: r.occupants.map((o) =>
          o.id === _req.user!.id
            ? o
            : { id: o.id, name: o.name, roll_number: o.roll_number, department: o.department }
        ),
      }));
  res.json({ rooms: sanitized, summary });
});

apiRouter.get('/notifications', requireAuth, (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50'
  ).all(req.user!.id);
  const unread = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user!.id) as { c: number }).c;
  res.json({ notifications: rows, unread_count: unread });
});

apiRouter.post('/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

apiRouter.post('/notifications/:id/read', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
  res.json({ ok: true });
});

// ==========================================
// STUDENT PORTAL ROUTES
// ==========================================

apiRouter.get('/student/preferences', requireAuth, (req, res) => {
  const pref = db.prepare('SELECT * FROM preferences WHERE student_id = ?').get(req.user!.id) ?? null;
  res.json({ preferences: pref });
});

apiRouter.post('/student/recommendations', requireAuth, (req, res) => {
  const preferred_room_type = req.body?.preferred_room_type ? String(req.body.preferred_room_type) : null;
  const preferred_floor = req.body?.preferred_floor ? Number(req.body.preferred_floor) : null;
  const wants_ac =
    req.body?.wants_ac === null || req.body?.wants_ac === undefined || req.body?.wants_ac === ''
      ? null
      : Number(req.body.wants_ac) ? 1 : 0;
  const p1 = req.body?.preferred_room_id_1 ? Number(req.body.preferred_room_id_1) : null;
  const p2 = req.body?.preferred_room_id_2 ? Number(req.body.preferred_room_id_2) : null;
  const p3 = req.body?.preferred_room_id_3 ? Number(req.body.preferred_room_id_3) : null;
  const preferred_roommate_roll = req.body?.preferred_roommate_roll
    ? String(req.body.preferred_roommate_roll).trim().toUpperCase()
    : null;

  // Validate room IDs are distinct when supplied
  const picked = [p1, p2, p3].filter((v): v is number => v !== null && !Number.isNaN(v));
  const uniquePicked = new Set(picked);
  if (picked.length !== uniquePicked.size) {
    res.status(400).json({ error: 'Please choose three distinct rooms for preferences #1, #2, and #3.' });
    return;
  }

  // Persist student preferences
  db.prepare(`
    INSERT INTO preferences (student_id, preferred_room_type, preferred_floor, wants_ac, preferred_room_id_1, preferred_room_id_2, preferred_room_id_3, preferred_roommate_roll, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(student_id) DO UPDATE SET
      preferred_room_type = excluded.preferred_room_type,
      preferred_floor = excluded.preferred_floor,
      wants_ac = excluded.wants_ac,
      preferred_room_id_1 = excluded.preferred_room_id_1,
      preferred_room_id_2 = excluded.preferred_room_id_2,
      preferred_room_id_3 = excluded.preferred_room_id_3,
      preferred_roommate_roll = excluded.preferred_roommate_roll,
      updated_at = datetime('now')
  `).run(req.user!.id, preferred_room_type, preferred_floor, wants_ac, p1, p2, p3, preferred_roommate_roll);

  if (preferred_roommate_roll !== null) {
    db.prepare('UPDATE users SET preferred_roommate_roll = ? WHERE id = ?').run(preferred_roommate_roll || null, req.user!.id);
  }

  const rooms = getRoomsWithAvailability(false);
  const input: AllocationStudentInput = {
    id: req.user!.id,
    roll_number: req.user!.roll_number || 'STUDENT',
    name: req.user!.name,
    preferred_room_type,
    preferred_floor,
    wants_ac,
    preferred_room_ids: picked,
    preferred_roommate_roll,
  };

  const result = generateStudentRecommendations(input, rooms);
  res.json(result);
});

apiRouter.post('/student/requests', requireAuth, (req, res) => {
  if (req.user!.role !== 'student') {
    res.status(403).json({ error: 'Only students can submit room requests.' });
    return;
  }
  const selectedRoomId = Number(req.body?.selected_room_id);
  const preferenceRank = Math.max(0, Math.min(3, Number(req.body?.preference_rank) || 0));
  const matchScore = Math.max(0, Math.min(100, Number(req.body?.match_score) || 0));
  const matchExplanation = String(req.body?.match_explanation ?? '').slice(0, 300);
  const studentNote = String(req.body?.student_note ?? '').trim().slice(0, 500);

  if (!selectedRoomId || Number.isNaN(selectedRoomId)) {
    res.status(400).json({ error: 'Please select a valid room.' });
    return;
  }

  try {
    const requestRow = db.transaction(() => {
      const rooms = getRoomsWithAvailability(false);
      const room = rooms.find((r) => r.id === selectedRoomId);
      if (!room) {
        throw Object.assign(new Error('Selected room was not found or is inactive.'), { status: 404 });
      }
      if (room.available <= 0) {
        throw Object.assign(new Error('This room is no longer available. Please choose another option.'), { status: 409 });
      }
      const existingAlloc = db.prepare(
        'SELECT room_id FROM allocations WHERE student_id = ? AND active = 1'
      ).get(req.user!.id) as { room_id: number } | undefined;
      if (existingAlloc && existingAlloc.room_id === selectedRoomId) {
        throw Object.assign(new Error('You are already allocated to this room.'), { status: 409 });
      }
      const dupPending = db.prepare(
        "SELECT id FROM room_requests WHERE student_id = ? AND status = 'Pending' AND selected_room_id = ?"
      ).get(req.user!.id, selectedRoomId);
      if (dupPending) {
        throw Object.assign(new Error('You already have a pending request for this room.'), { status: 409 });
      }
      const anyPending = db.prepare(
        "SELECT id FROM room_requests WHERE student_id = ? AND status = 'Pending'"
      ).get(req.user!.id);
      if (anyPending) {
        throw Object.assign(
          new Error('You already have a pending room request. Withdraw it before submitting a new one.'),
          { status: 409 }
        );
      }

      const info = db.prepare(`
        INSERT INTO room_requests (student_id, selected_room_id, preference_rank, match_score, match_explanation, status, student_note)
        VALUES (?, ?, ?, ?, ?, 'Pending', ?)
      `).run(req.user!.id, selectedRoomId, preferenceRank, matchScore, matchExplanation, studentNote);

      createNotification(
        req.user!.id,
        `Request Submitted for Room ${room.room_number}`,
        `Your request is now Pending admin review. Your current room assignment has not changed.`,
        'info'
      );

      return db.prepare('SELECT * FROM room_requests WHERE id = ?').get(Number(info.lastInsertRowid));
    })();

    res.status(201).json({ request: requestRow });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not submit request.' });
  }
});

apiRouter.get('/student/requests', requireAuth, (req, res) => {
  const rooms = getRoomsWithAvailability(true);
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const rows = db.prepare(`
    SELECT rr.*, u.name as student_name, u.roll_number, u.department
    FROM room_requests rr
    JOIN users u ON u.id = rr.student_id
    WHERE rr.student_id = ?
    ORDER BY rr.created_at DESC, rr.id DESC
  `).all(req.user!.id) as Array<Record<string, unknown>>;

  const enriched = rows.map((row) => {
    const room = roomMap.get(Number(row.selected_room_id));
    return {
      ...row,
      room_number: room?.room_number ?? '—',
      block: room?.block ?? '',
      floor: room?.floor ?? 0,
      room_type: room?.room_type ?? '',
      has_ac: room?.has_ac ?? 0,
      room_capacity: room?.capacity ?? 0,
      room_occupied: room?.occupied ?? 0,
      room_available: room?.available ?? 0,
    };
  });
  res.json({ requests: enriched });
});

apiRouter.post('/student/requests/:id/withdraw', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM room_requests WHERE id = ? AND student_id = ?').get(id, req.user!.id) as
    | { id: number; status: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Request not found.' });
    return;
  }
  if (row.status !== 'Pending') {
    res.status(409).json({ error: 'Only pending requests can be withdrawn.' });
    return;
  }
  db.prepare("UPDATE room_requests SET status = 'Withdrawn', decided_at = datetime('now') WHERE id = ?").run(id);
  res.json({ ok: true });
});

// ==========================================
// ROOM SWAP WORKFLOW ROUTES
// ==========================================

function loadSwapApplications(viewerUser: AuthUser) {
  const apps = db.prepare(`
    SELECT sa.*,
      u.name as owner_name, u.roll_number as owner_roll,
      r.room_number as current_room_number, r.block as current_room_block, r.floor as current_room_floor,
      r.room_type as current_room_type, r.has_ac as current_room_ac
    FROM swap_applications sa
    JOIN users u ON u.id = sa.owner_student_id
    JOIN rooms r ON r.id = sa.current_room_id
    ORDER BY sa.created_at DESC, sa.id DESC
  `).all() as Array<Record<string, unknown>>;

  const allInterests = db.prepare(`
    SELECT si.*,
      u.name as interested_student_name, u.roll_number as interested_student_roll,
      r.room_number as current_room_number, r.room_type as current_room_type,
      r.floor as current_room_floor, r.has_ac as current_room_ac
    FROM swap_interests si
    JOIN users u ON u.id = si.interested_student_id
    JOIN rooms r ON r.id = si.current_room_id
    ORDER BY si.created_at DESC, si.id DESC
  `).all() as Array<Record<string, unknown>>;

  const interestMap = new Map<number, Array<Record<string, unknown>>>();
  for (const intr of allInterests) {
    const appId = Number(intr.swap_application_id);
    if (!interestMap.has(appId)) interestMap.set(appId, []);
    interestMap.get(appId)!.push(intr);
  }

  return apps.map((app) => {
    const appId = Number(app.id);
    const isOwner = Number(app.owner_student_id) === viewerUser.id;
    const isAdmin = viewerUser.role === 'admin';
    const rawInterests = interestMap.get(appId) ?? [];
    const hasExpressedInterest = rawInterests.some((i) => Number(i.interested_student_id) === viewerUser.id);

    // Privacy safeguard: only reveal full names/interests to Admin, Owner, or the matching Student
    const visibleInterests = isAdmin || isOwner
      ? rawInterests
      : rawInterests.filter((i) => Number(i.interested_student_id) === viewerUser.id);

    return {
      ...app,
      owner_name: isAdmin || isOwner ? app.owner_name : `Student (${String(app.owner_roll).slice(0, 2)}***)`,
      owner_roll: isAdmin || isOwner ? app.owner_roll : 'Protected',
      interests: visibleInterests,
      is_owner: isOwner,
      has_expressed_interest: hasExpressedInterest,
    };
  });
}

apiRouter.get('/swaps', requireAuth, (req, res) => {
  res.json({ swaps: loadSwapApplications(req.user!) });
});

apiRouter.post('/swaps', requireAuth, (req, res) => {
  if (req.user!.role !== 'student') {
    res.status(403).json({ error: 'Only students can publish swap applications.' });
    return;
  }
  const desired_room_type = req.body?.desired_room_type ? String(req.body.desired_room_type) : null;
  const desired_floor = req.body?.desired_floor ? Number(req.body.desired_floor) : null;
  const desired_ac =
    req.body?.desired_ac === null || req.body?.desired_ac === undefined || req.body?.desired_ac === ''
      ? null
      : Number(req.body.desired_ac) ? 1 : 0;
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500);

  try {
    const swap = db.transaction(() => {
      const alloc = db.prepare('SELECT room_id FROM allocations WHERE student_id = ? AND active = 1').get(req.user!.id) as
        | { room_id: number }
        | undefined;
      if (!alloc) {
        throw Object.assign(new Error('You must already have an active room allocation to request a room swap.'), { status: 400 });
      }
      const activeApp = db.prepare(`
        SELECT id FROM swap_applications
        WHERE owner_student_id = ? AND status IN ('Open', 'Interest Received', 'Pending Admin Approval')
      `).get(req.user!.id);
      if (activeApp) {
        throw Object.assign(new Error('You already have an active swap application.'), { status: 409 });
      }
      const matchedElsewhere = db.prepare(`
        SELECT si.id FROM swap_interests si
        JOIN swap_applications sa ON sa.id = si.swap_application_id
        WHERE si.interested_student_id = ? AND si.status = 'Matched' AND sa.status = 'Pending Admin Approval'
      `).get(req.user!.id);
      if (matchedElsewhere) {
        throw Object.assign(new Error('You are already part of a matched swap waiting for admin approval.'), { status: 409 });
      }

      const info = db.prepare(`
        INSERT INTO swap_applications (owner_student_id, current_room_id, desired_room_type, desired_floor, desired_ac, reason, status)
        VALUES (?, ?, ?, ?, ?, ?, 'Open')
      `).run(req.user!.id, alloc.room_id, desired_room_type, desired_floor, desired_ac, reason);

      return db.prepare('SELECT * FROM swap_applications WHERE id = ?').get(Number(info.lastInsertRowid));
    })();

    res.status(201).json({ swap });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not publish swap application.' });
  }
});

apiRouter.post('/swaps/:id/interest', requireAuth, (req, res) => {
  if (req.user!.role !== 'student') {
    res.status(403).json({ error: 'Only students can express swap interest.' });
    return;
  }
  const appId = Number(req.params.id);
  const message = String(req.body?.message ?? '').trim().slice(0, 400);

  try {
    db.transaction(() => {
      const app = db.prepare('SELECT * FROM swap_applications WHERE id = ?').get(appId) as
        | { id: number; owner_student_id: number; status: string }
        | undefined;
      if (!app) {
        throw Object.assign(new Error('Swap application not found.'), { status: 404 });
      }
      if (app.owner_student_id === req.user!.id) {
        throw Object.assign(new Error('You cannot express interest in your own swap application.'), { status: 400 });
      }
      if (!['Open', 'Interest Received'].includes(app.status)) {
        throw Object.assign(new Error('This swap application is no longer accepting interest.'), { status: 409 });
      }
      const alloc = db.prepare('SELECT room_id FROM allocations WHERE student_id = ? AND active = 1').get(req.user!.id) as
        | { room_id: number }
        | undefined;
      if (!alloc) {
        throw Object.assign(new Error('You must have an active room allocation to swap rooms.'), { status: 400 });
      }
      const activeMatch = db.prepare(`
        SELECT si.id FROM swap_interests si
        JOIN swap_applications sa ON sa.id = si.swap_application_id
        WHERE si.interested_student_id = ? AND si.status = 'Matched' AND sa.status = 'Pending Admin Approval'
      `).get(req.user!.id);
      if (activeMatch) {
        throw Object.assign(new Error('You are already matched in another pending swap proposal.'), { status: 409 });
      }
      const ownerActiveMatch = db.prepare(`
        SELECT id FROM swap_applications
        WHERE owner_student_id = ? AND status = 'Pending Admin Approval'
      `).get(req.user!.id);
      if (ownerActiveMatch) {
        throw Object.assign(new Error('You already have a matched swap awaiting admin approval.'), { status: 409 });
      }
      const dup = db.prepare('SELECT id FROM swap_interests WHERE swap_application_id = ? AND interested_student_id = ?').get(appId, req.user!.id);
      if (dup) {
        throw Object.assign(new Error('You have already expressed interest in this swap.'), { status: 409 });
      }

      db.prepare(`
        INSERT INTO swap_interests (swap_application_id, interested_student_id, current_room_id, message, status)
        VALUES (?, ?, ?, ?, 'Interested')
      `).run(appId, req.user!.id, alloc.room_id, message);

      db.prepare("UPDATE swap_applications SET status = 'Interest Received' WHERE id = ? AND status = 'Open'").run(appId);

      createNotification(
        app.owner_student_id,
        'New Room Swap Interest',
        'Another student has expressed interest in your room swap application. Review it under Room Swap.',
        'info'
      );
    })();

    res.status(201).json({ ok: true });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not submit swap interest.' });
  }
});

apiRouter.post('/swaps/:id/match/:interestId', requireAuth, (req, res) => {
  const appId = Number(req.params.id);
  const interestId = Number(req.params.interestId);

  try {
    db.transaction(() => {
      const app = db.prepare('SELECT * FROM swap_applications WHERE id = ?').get(appId) as
        | { id: number; owner_student_id: number; status: string }
        | undefined;
      if (!app) {
        throw Object.assign(new Error('Swap application not found.'), { status: 404 });
      }
      if (app.owner_student_id !== req.user!.id) {
        throw Object.assign(new Error('Only the swap applicant can select a match.'), { status: 403 });
      }
      if (!['Open', 'Interest Received'].includes(app.status)) {
        throw Object.assign(new Error('This swap application already has a matched proposal or is closed.'), { status: 409 });
      }
      const interest = db.prepare('SELECT * FROM swap_interests WHERE id = ? AND swap_application_id = ?').get(interestId, appId) as
        | { id: number; interested_student_id: number; status: string }
        | undefined;
      if (!interest || interest.status !== 'Interested') {
        throw Object.assign(new Error('That interest entry is no longer available.'), { status: 409 });
      }

      // Check neither student is already matched in another active swap
      const conflictingMatch = db.prepare(`
        SELECT si.id FROM swap_interests si
        JOIN swap_applications sa ON sa.id = si.swap_application_id
        WHERE (si.interested_student_id IN (?, ?) OR sa.owner_student_id IN (?, ?))
          AND sa.status = 'Pending Admin Approval'
      `).get(app.owner_student_id, interest.interested_student_id, app.owner_student_id, interest.interested_student_id);
      if (conflictingMatch) {
        throw Object.assign(new Error('One of the students is already matched in another active swap proposal.'), { status: 409 });
      }

      db.prepare("UPDATE swap_interests SET status = 'Matched' WHERE id = ?").run(interestId);
      db.prepare("UPDATE swap_applications SET status = 'Pending Admin Approval', matched_interest_id = ? WHERE id = ?").run(interestId, appId);

      createNotification(
        interest.interested_student_id,
        'Swap Match Accepted — Pending Admin Approval',
        'Your swap interest was selected and sent to the administrator for final approval. Both rooms remain unchanged until approved.',
        'info'
      );
      createNotification(
        app.owner_student_id,
        'Swap Proposal Sent to Admin',
        'Your matched room swap is awaiting admin review. Your current room remains unchanged until approved.',
        'info'
      );
    })();

    res.json({ ok: true });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not match swap proposal.' });
  }
});

apiRouter.post('/swaps/:id/withdraw', requireAuth, (req, res) => {
  const appId = Number(req.params.id);
  const app = db.prepare('SELECT * FROM swap_applications WHERE id = ?').get(appId) as
    | { id: number; owner_student_id: number; status: string }
    | undefined;
  if (!app) {
    res.status(404).json({ error: 'Swap application not found.' });
    return;
  }
  if (app.owner_student_id !== req.user!.id) {
    res.status(403).json({ error: 'Only the applicant can withdraw this swap.' });
    return;
  }
  if (['Completed', 'Approved', 'Withdrawn', 'Rejected'].includes(app.status)) {
    res.status(409).json({ error: 'This swap application is already closed.' });
    return;
  }
  db.transaction(() => {
    db.prepare("UPDATE swap_applications SET status = 'Withdrawn', decided_at = datetime('now') WHERE id = ?").run(appId);
    db.prepare("UPDATE swap_interests SET status = 'Withdrawn' WHERE swap_application_id = ? AND status IN ('Interested', 'Matched')").run(appId);
  })();
  res.json({ ok: true });
});

// ==========================================
// ADMIN PORTAL ROUTES
// ==========================================

apiRouter.get('/admin/overview', requireAdmin, (_req, res) => {
  const rooms = getRoomsWithAvailability(false);
  const totalStudents = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as { c: number }).c;
  const allocatedStudents = (db.prepare('SELECT COUNT(*) as c FROM allocations WHERE active = 1').get() as { c: number }).c;
  const pendingRequests = (db.prepare("SELECT COUNT(*) as c FROM room_requests WHERE status = 'Pending'").get() as { c: number }).c;
  const pendingSwaps = (db.prepare("SELECT COUNT(*) as c FROM swap_applications WHERE status = 'Pending Admin Approval'").get() as { c: number }).c;
  const openSwaps = (db.prepare("SELECT COUNT(*) as c FROM swap_applications WHERE status IN ('Open', 'Interest Received')").get() as { c: number }).c;

  const totalBeds = rooms.reduce((s, r) => s + r.capacity, 0);
  const occupiedBeds = rooms.reduce((s, r) => s + r.occupied, 0);
  const availableBeds = rooms.reduce((s, r) => s + r.available, 0);

  const typeMap = new Map<string, { room_type: string; total_beds: number; occupied_beds: number; available_beds: number }>();
  const floorMap = new Map<number, { floor: number; total_beds: number; occupied_beds: number; available_beds: number }>();

  for (const r of rooms) {
    if (!typeMap.has(r.room_type)) typeMap.set(r.room_type, { room_type: r.room_type, total_beds: 0, occupied_beds: 0, available_beds: 0 });
    const tm = typeMap.get(r.room_type)!;
    tm.total_beds += r.capacity;
    tm.occupied_beds += r.occupied;
    tm.available_beds += r.available;

    if (!floorMap.has(r.floor)) floorMap.set(r.floor, { floor: r.floor, total_beds: 0, occupied_beds: 0, available_beds: 0 });
    const fm = floorMap.get(r.floor)!;
    fm.total_beds += r.capacity;
    fm.occupied_beds += r.occupied;
    fm.available_beds += r.available;
  }

  const recentActivity = db.prepare(`
    SELECT h.id, h.student_id, u.name as student_name, u.roll_number,
      r1.room_number as old_room_number, r2.room_number as new_room_number,
      h.action_type, h.note, h.actor, h.created_at
    FROM allocation_history h
    JOIN users u ON u.id = h.student_id
    LEFT JOIN rooms r1 ON r1.id = h.old_room_id
    LEFT JOIN rooms r2 ON r2.id = h.new_room_id
    ORDER BY h.created_at DESC, h.id DESC
    LIMIT 10
  `).all();

  // Compute cumulative occupancy trend across recent allocation dates (real DB-driven!)
  const dates = ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Today'];
  const allocDates = db.prepare(`
    SELECT CAST(julianday('now') - julianday(assigned_date) AS INTEGER) as days_ago
    FROM allocations WHERE active = 1
  `).all() as Array<{ days_ago: number }>;
  const trend = dates.map((label, idx) => {
    const threshold = 6 - idx; // 6 days ago -> Today (0)
    const occAtDay = allocDates.filter((d) => d.days_ago >= threshold).length;
    return {
      label,
      occupied: occAtDay,
      available: Math.max(0, totalBeds - occAtDay),
    };
  });

  res.json({
    total_students: totalStudents,
    allocated_students: allocatedStudents,
    unassigned_students: Math.max(0, totalStudents - allocatedStudents),
    total_rooms: rooms.length,
    total_beds: totalBeds,
    occupied_beds: occupiedBeds,
    available_beds: availableBeds,
    pending_requests: pendingRequests,
    pending_swaps: pendingSwaps,
    open_swaps: openSwaps,
    room_status_counts: {
      Full: rooms.filter((r) => r.status === 'Full').length,
      Partial: rooms.filter((r) => r.status === 'Partial').length,
      Empty: rooms.filter((r) => r.status === 'Empty').length,
    },
    type_breakdown: Array.from(typeMap.values()),
    floor_breakdown: Array.from(floorMap.values()).sort((a, b) => a.floor - b.floor),
    recent_activity: recentActivity,
    trend,
  });
});

// Admin Room CRUD
apiRouter.get('/admin/rooms', requireAdmin, (_req, res) => {
  res.json({ rooms: getRoomsWithAvailability(true) });
});

apiRouter.post('/admin/rooms', requireAdmin, (req, res) => {
  const room_number = String(req.body?.room_number ?? '').trim().toUpperCase();
  const block = String(req.body?.block ?? 'Block A').trim();
  const floor = Number(req.body?.floor);
  const room_type = String(req.body?.room_type ?? 'Double');
  const has_ac = req.body?.has_ac ? 1 : 0;
  const capacity = Number(req.body?.capacity);
  const notes = String(req.body?.notes ?? '').trim().slice(0, 300);

  if (!room_number) {
    res.status(400).json({ error: 'Room number is required.' });
    return;
  }
  if (!['Single', 'Double', 'Triple', 'Quad'].includes(room_type)) {
    res.status(400).json({ error: 'Invalid room type.' });
    return;
  }
  if (!Number.isInteger(floor) || floor < 1 || floor > 20) {
    res.status(400).json({ error: 'Floor must be a positive integer.' });
    return;
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 12) {
    res.status(400).json({ error: 'Capacity must be an integer between 1 and 12.' });
    return;
  }

  const dup = db.prepare('SELECT id FROM rooms WHERE upper(room_number) = ?').get(room_number);
  if (dup) {
    res.status(409).json({ error: `Room ${room_number} already exists.` });
    return;
  }

  const info = db.prepare(`
    INSERT INTO rooms (room_number, block, floor, room_type, has_ac, capacity, active, notes)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `).run(room_number, block || 'Block A', floor, room_type, has_ac, capacity, notes);

  const created = getRoomsWithAvailability(true).find((r) => r.id === Number(info.lastInsertRowid));
  res.status(201).json({ room: created });
});

apiRouter.put('/admin/rooms/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as
    | { id: number; room_number: string; capacity: number; active: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }

  const room_number = String(req.body?.room_number ?? existing.room_number).trim().toUpperCase();
  const block = String(req.body?.block ?? 'Block A').trim();
  const floor = Number(req.body?.floor);
  const room_type = String(req.body?.room_type ?? 'Double');
  const has_ac = req.body?.has_ac ? 1 : 0;
  const capacity = Number(req.body?.capacity);
  const active = req.body?.active === false || req.body?.active === 0 ? 0 : 1;
  const notes = String(req.body?.notes ?? '').trim().slice(0, 300);

  if (!room_number || !['Single', 'Double', 'Triple', 'Quad'].includes(room_type)) {
    res.status(400).json({ error: 'Invalid room details.' });
    return;
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 12) {
    res.status(400).json({ error: 'Capacity must be an integer between 1 and 12.' });
    return;
  }
  const dup = db.prepare('SELECT id FROM rooms WHERE upper(room_number) = ? AND id != ?').get(room_number, id);
  if (dup) {
    res.status(409).json({ error: `Room number ${room_number} is already in use.` });
    return;
  }

  const occupied = (db.prepare('SELECT COUNT(*) as c FROM allocations WHERE room_id = ? AND active = 1').get(id) as { c: number }).c;
  if (capacity < occupied) {
    res.status(409).json({
      error: `Cannot reduce capacity to ${capacity}; there are currently ${occupied} active occupants in this room.`,
    });
    return;
  }
  if (active === 0 && occupied > 0) {
    res.status(409).json({
      error: `Cannot deactivate a room with ${occupied} active occupants. Reassign them first.`,
    });
    return;
  }

  db.prepare(`
    UPDATE rooms SET room_number = ?, block = ?, floor = ?, room_type = ?, has_ac = ?, capacity = ?, active = ?, notes = ?
    WHERE id = ?
  `).run(room_number, block || 'Block A', floor || 1, room_type, has_ac, capacity, active, notes, id);

  const updated = getRoomsWithAvailability(true).find((r) => r.id === id);
  res.json({ room: updated });
});

// Admin Students List
apiRouter.get('/admin/students', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.email, u.department, u.year, u.preferred_roommate_roll,
      CASE WHEN u.password_hash IS NOT NULL THEN 1 ELSE 0 END as account_activated,
      r.id as room_id, r.room_number, r.room_type,
      (SELECT COUNT(*) FROM room_requests rr WHERE rr.student_id = u.id AND rr.status = 'Pending') as pending_requests
    FROM users u
    LEFT JOIN allocations a ON a.student_id = u.id AND a.active = 1
    LEFT JOIN rooms r ON r.id = a.room_id
    WHERE u.role = 'student'
    ORDER BY u.roll_number ASC
  `).all() as Array<Record<string, unknown>>;
  res.json({
    students: rows.map((r) => ({ ...r, account_activated: Boolean(r.account_activated) })),
  });
});

// Admin manual assign / unassign
apiRouter.post('/admin/students/:id/assign', requireAdmin, (req, res) => {
  const studentId = Number(req.params.id);
  const roomId = req.body?.room_id === null || req.body?.room_id === '' ? null : Number(req.body?.room_id);
  const note = String(req.body?.note ?? 'Manual admin adjustment').trim().slice(0, 300);

  try {
    db.transaction(() => {
      const student = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student'").get(studentId) as
        | { id: number; name: string }
        | undefined;
      if (!student) {
        throw Object.assign(new Error('Student not found.'), { status: 404 });
      }
      const oldAlloc = db.prepare(`
        SELECT a.id, a.room_id, r.room_number
        FROM allocations a JOIN rooms r ON r.id = a.room_id
        WHERE a.student_id = ? AND a.active = 1
      `).get(studentId) as { id: number; room_id: number; room_number: string } | undefined;

      if (roomId === null) {
        if (!oldAlloc) return;
        db.prepare('UPDATE allocations SET active = 0 WHERE id = ?').run(oldAlloc.id);
        db.prepare(`
          INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
          VALUES (?, ?, NULL, 'Deallocated', ?, ?)
        `).run(studentId, oldAlloc.room_id, note, req.user!.name);
        createNotification(studentId, 'Room Unassigned', `You were removed from Room ${oldAlloc.room_number}. ${note}`, 'warning');
        return;
      }

      const targetRoom = db.prepare('SELECT id, room_number, capacity, active FROM rooms WHERE id = ?').get(roomId) as
        | { id: number; room_number: string; capacity: number; active: number }
        | undefined;
      if (!targetRoom || !targetRoom.active) {
        throw Object.assign(new Error('Target room not found or inactive.'), { status: 404 });
      }
      if (oldAlloc && oldAlloc.room_id === roomId) {
        throw Object.assign(new Error('Student is already assigned to this room.'), { status: 409 });
      }
      const occupied = (db.prepare('SELECT COUNT(*) as c FROM allocations WHERE room_id = ? AND active = 1').get(roomId) as { c: number }).c;
      if (occupied >= targetRoom.capacity) {
        throw Object.assign(new Error('This room is no longer available. Please choose another option.'), { status: 409 });
      }

      if (oldAlloc) {
        db.prepare('UPDATE allocations SET active = 0 WHERE id = ?').run(oldAlloc.id);
      }
      db.prepare(`
        INSERT INTO allocations (student_id, room_id, active, assigned_by)
        VALUES (?, ?, 1, ?)
      `).run(studentId, roomId, req.user!.name);
      db.prepare(`
        INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
        VALUES (?, ?, ?, 'Manual Assign', ?, ?)
      `).run(studentId, oldAlloc?.room_id ?? null, roomId, note, req.user!.name);

      createNotification(
        studentId,
        `Room Assigned: ${targetRoom.room_number}`,
        `Administrator assigned you to Room ${targetRoom.room_number}.`,
        'success'
      );
    })();

    res.json({ ok: true });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Assignment failed.' });
  }
});

// Admin Room Request Approvals
apiRouter.get('/admin/requests', requireAdmin, (_req, res) => {
  const rooms = getRoomsWithAvailability(true);
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const rows = db.prepare(`
    SELECT rr.*, u.name as student_name, u.roll_number, u.department,
      cr.room_number as current_room_number
    FROM room_requests rr
    JOIN users u ON u.id = rr.student_id
    LEFT JOIN allocations ca ON ca.student_id = u.id AND ca.active = 1
    LEFT JOIN rooms cr ON cr.id = ca.room_id
    ORDER BY CASE rr.status WHEN 'Pending' THEN 0 ELSE 1 END, rr.created_at DESC
  `).all() as Array<Record<string, unknown>>;

  const enriched = rows.map((row) => {
    const room = roomMap.get(Number(row.selected_room_id));
    return {
      ...row,
      room_number: room?.room_number ?? '—',
      block: room?.block ?? '',
      floor: room?.floor ?? 0,
      room_type: room?.room_type ?? '',
      has_ac: room?.has_ac ?? 0,
      room_capacity: room?.capacity ?? 0,
      room_occupied: room?.occupied ?? 0,
      room_available: room?.available ?? 0,
    };
  });
  res.json({ requests: enriched });
});

apiRouter.post('/admin/requests/:id/decide', requireAdmin, (req, res) => {
  const reqId = Number(req.params.id);
  const decision = String(req.body?.decision ?? '');
  const adminNote = String(req.body?.admin_note ?? '').trim().slice(0, 400);

  if (!['approve', 'reject'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be approve or reject.' });
    return;
  }

  try {
    db.transaction(() => {
      const requestRow = db.prepare('SELECT * FROM room_requests WHERE id = ?').get(reqId) as
        | { id: number; student_id: number; selected_room_id: number; status: string }
        | undefined;
      if (!requestRow) {
        throw Object.assign(new Error('Room request not found.'), { status: 404 });
      }
      if (requestRow.status !== 'Pending') {
        throw Object.assign(new Error(`This request was already ${requestRow.status.toLowerCase()}.`), { status: 409 });
      }

      const room = db.prepare('SELECT id, room_number, capacity, active FROM rooms WHERE id = ?').get(requestRow.selected_room_id) as
        | { id: number; room_number: string; capacity: number; active: number }
        | undefined;
      if (!room) {
        throw Object.assign(new Error('Target room no longer exists.'), { status: 404 });
      }

      if (decision === 'reject') {
        db.prepare(`
          UPDATE room_requests SET status = 'Rejected', admin_note = ?, decided_by = ?, decided_at = datetime('now')
          WHERE id = ?
        `).run(adminNote, req.user!.name, reqId);
        createNotification(
          requestRow.student_id,
          `Request for Room ${room.room_number} Rejected`,
          adminNote ? `Reason: ${adminNote}` : 'Your request was declined by the administrator. Your current room remains unchanged.',
          'warning'
        );
        return;
      }

      // Revalidate room active & live bed capacity inside the atomic transaction!
      if (!room.active) {
        throw Object.assign(new Error('This room is inactive. Please choose another option.'), { status: 409 });
      }
      const occupied = (db.prepare(
        'SELECT COUNT(*) as c FROM allocations WHERE room_id = ? AND active = 1'
      ).get(room.id) as { c: number }).c;
      if (occupied >= room.capacity) {
        throw Object.assign(new Error('This room is no longer available. Please choose another option.'), { status: 409 });
      }

      const oldAlloc = db.prepare(`
        SELECT id, room_id FROM allocations WHERE student_id = ? AND active = 1
      `).get(requestRow.student_id) as { id: number; room_id: number } | undefined;

      if (oldAlloc) {
        db.prepare('UPDATE allocations SET active = 0 WHERE id = ?').run(oldAlloc.id);
      }

      db.prepare(`
        INSERT INTO allocations (student_id, room_id, active, assigned_by)
        VALUES (?, ?, 1, ?)
      `).run(requestRow.student_id, room.id, req.user!.name);

      db.prepare(`
        UPDATE room_requests SET status = 'Approved', admin_note = ?, decided_by = ?, decided_at = datetime('now')
        WHERE id = ?
      `).run(adminNote, req.user!.name, reqId);

      db.prepare(`
        INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
        VALUES (?, ?, ?, 'Request Approved', ?, ?)
      `).run(requestRow.student_id, oldAlloc?.room_id ?? null, room.id, adminNote || `Approved room request #${reqId}`, req.user!.name);

      createNotification(
        requestRow.student_id,
        `Room ${room.room_number} Approved`,
        `Your room request has been approved! You are now assigned to Room ${room.room_number}.`,
        'success'
      );
    })();

    res.json({ ok: true });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not process decision.' });
  }
});

// Admin Atomic Swap Approval
apiRouter.post('/admin/swaps/:id/decide', requireAdmin, (req, res) => {
  const appId = Number(req.params.id);
  const decision = String(req.body?.decision ?? '');
  const adminNote = String(req.body?.admin_note ?? '').trim().slice(0, 400);

  if (!['approve', 'reject'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be approve or reject.' });
    return;
  }

  try {
    db.transaction(() => {
      const app = db.prepare('SELECT * FROM swap_applications WHERE id = ?').get(appId) as
        | {
            id: number;
            owner_student_id: number;
            current_room_id: number;
            matched_interest_id: number | null;
            status: string;
          }
        | undefined;
      if (!app) {
        throw Object.assign(new Error('Swap application not found.'), { status: 404 });
      }
      if (app.status !== 'Pending Admin Approval' || !app.matched_interest_id) {
        throw Object.assign(new Error('Only matched swap proposals waiting for approval can be decided.'), { status: 409 });
      }
      const interest = db.prepare('SELECT * FROM swap_interests WHERE id = ?').get(app.matched_interest_id) as
        | { id: number; interested_student_id: number; current_room_id: number }
        | undefined;
      if (!interest) {
        throw Object.assign(new Error('Matched student interest record not found.'), { status: 404 });
      }

      if (decision === 'reject') {
        db.prepare(`
          UPDATE swap_applications SET status = 'Rejected', admin_note = ?, decided_by = ?, decided_at = datetime('now')
          WHERE id = ?
        `).run(adminNote, req.user!.name, appId);
        db.prepare("UPDATE swap_interests SET status = 'Rejected' WHERE id = ?").run(interest.id);
        db.prepare(`
          INSERT INTO swap_history (swap_application_id, student_a_id, student_a_old_room_id, student_a_new_room_id, student_b_id, student_b_old_room_id, student_b_new_room_id, decision, admin_note, actor)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Rejected', ?, ?)
        `).run(appId, app.owner_student_id, app.current_room_id, app.current_room_id, interest.interested_student_id, interest.current_room_id, interest.current_room_id, adminNote, req.user!.name);

        createNotification(app.owner_student_id, 'Room Swap Rejected', adminNote || 'Your swap proposal was declined. No rooms were changed.', 'warning');
        createNotification(interest.interested_student_id, 'Room Swap Rejected', adminNote || 'Your swap proposal was declined. No rooms were changed.', 'warning');
        return;
      }

      // ATOMIC EXCHANGE: verify both students still actively occupy their expected rooms!
      const allocA = db.prepare('SELECT id, room_id FROM allocations WHERE student_id = ? AND active = 1').get(app.owner_student_id) as
        | { id: number; room_id: number }
        | undefined;
      const allocB = db.prepare('SELECT id, room_id FROM allocations WHERE student_id = ? AND active = 1').get(interest.interested_student_id) as
        | { id: number; room_id: number }
        | undefined;

      if (!allocA || !allocB) {
        throw Object.assign(new Error('Both students must still hold active room allocations to execute this swap.'), { status: 409 });
      }
      if (allocA.room_id === allocB.room_id) {
        throw Object.assign(new Error('Both students are already assigned to the same room.'), { status: 409 });
      }

      const roomA = db.prepare('SELECT room_number FROM rooms WHERE id = ?').get(allocA.room_id) as { room_number: string };
      const roomB = db.prepare('SELECT room_number FROM rooms WHERE id = ?').get(allocB.room_id) as { room_number: string };

      // Swap inside ONE transaction — neither student is ever left unassigned!
      db.prepare('UPDATE allocations SET room_id = ?, assigned_date = datetime(\'now\'), assigned_by = ? WHERE id = ?').run(
        allocB.room_id, req.user!.name, allocA.id
      );
      db.prepare('UPDATE allocations SET room_id = ?, assigned_date = datetime(\'now\'), assigned_by = ? WHERE id = ?').run(
        allocA.room_id, req.user!.name, allocB.id
      );

      db.prepare(`
        UPDATE swap_applications SET status = 'Completed', admin_note = ?, decided_by = ?, decided_at = datetime('now')
        WHERE id = ?
      `).run(adminNote, req.user!.name, appId);
      db.prepare("UPDATE swap_interests SET status = 'Accepted' WHERE id = ?").run(interest.id);
      db.prepare("UPDATE swap_interests SET status = 'Rejected' WHERE swap_application_id = ? AND id != ? AND status = 'Interested'").run(appId, interest.id);

      db.prepare(`
        INSERT INTO swap_history (swap_application_id, student_a_id, student_a_old_room_id, student_a_new_room_id, student_b_id, student_b_old_room_id, student_b_new_room_id, decision, admin_note, actor)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?)
      `).run(appId, app.owner_student_id, allocA.room_id, allocB.room_id, interest.interested_student_id, allocB.room_id, allocA.room_id, adminNote, req.user!.name);

      db.prepare(`
        INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
        VALUES (?, ?, ?, 'Swap Exchange', ?, ?)
      `).run(app.owner_student_id, allocA.room_id, allocB.room_id, `Atomic swap #${appId} with Room ${roomB.room_number}`, req.user!.name);
      db.prepare(`
        INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
        VALUES (?, ?, ?, 'Swap Exchange', ?, ?)
      `).run(interest.interested_student_id, allocB.room_id, allocA.room_id, `Atomic swap #${appId} with Room ${roomA.room_number}`, req.user!.name);

      createNotification(app.owner_student_id, 'Room Swap Completed', `Approved! You have moved from Room ${roomA.room_number} to Room ${roomB.room_number}.`, 'success');
      createNotification(interest.interested_student_id, 'Room Swap Completed', `Approved! You have moved from Room ${roomB.room_number} to Room ${roomA.room_number}.`, 'success');
    })();

    res.json({ ok: true });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not process swap decision.' });
  }
});

// BFS Swap Planner Preview
apiRouter.get('/admin/ai/swap-plan/:swapId', requireAdmin, (req, res) => {
  const swapId = Number(req.params.swapId);
  const swap = db.prepare(`
    SELECT sa.id, u1.name as a_name, u1.roll_number as a_roll, r1.room_number as a_room,
      u2.name as b_name, u2.roll_number as b_roll, r2.room_number as b_room
    FROM swap_applications sa
    JOIN users u1 ON u1.id = sa.owner_student_id
    JOIN rooms r1 ON r1.id = sa.current_room_id
    JOIN swap_interests si ON si.id = sa.matched_interest_id
    JOIN users u2 ON u2.id = si.interested_student_id
    JOIN rooms r2 ON r2.id = si.current_room_id
    WHERE sa.id = ?
  `).get(swapId) as {
    a_name: string; a_roll: string; a_room: string;
    b_name: string; b_roll: string; b_room: string;
  } | undefined;
  if (!swap) {
    res.status(404).json({ error: 'Matched swap not found.' });
    return;
  }
  const plan = planSwapWithBFS(
    { name: swap.a_name, roll_number: swap.a_roll, room_number: swap.a_room },
    { name: swap.b_name, roll_number: swap.b_roll, room_number: swap.b_room }
  );
  res.json({ plan });
});

// ==========================================
// AI SEARCH ALGORITHMS (A*, GBFS, UCS, BFS)
// ==========================================

function loadUnassignedStudentsForAI(): AllocationStudentInput[] {
  const rows = db.prepare(`
    SELECT u.id, u.roll_number, u.name,
      p.preferred_room_type, p.preferred_floor, p.wants_ac,
      p.preferred_room_id_1, p.preferred_room_id_2, p.preferred_room_id_3,
      COALESCE(p.preferred_roommate_roll, u.preferred_roommate_roll) as roommate_roll
    FROM users u
    LEFT JOIN preferences p ON p.student_id = u.id
    WHERE u.role = 'student'
      AND NOT EXISTS (SELECT 1 FROM allocations a WHERE a.student_id = u.id AND a.active = 1)
    ORDER BY u.id ASC
  `).all() as Array<{
    id: number;
    roll_number: string;
    name: string;
    preferred_room_type: string | null;
    preferred_floor: number | null;
    wants_ac: number | null;
    preferred_room_id_1: number | null;
    preferred_room_id_2: number | null;
    preferred_room_id_3: number | null;
    roommate_roll: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    roll_number: r.roll_number,
    name: r.name,
    preferred_room_type: r.preferred_room_type,
    preferred_floor: r.preferred_floor,
    wants_ac: r.wants_ac,
    preferred_room_ids: [r.preferred_room_id_1, r.preferred_room_id_2, r.preferred_room_id_3].filter(
      (v): v is number => v !== null
    ),
    preferred_roommate_roll: r.roommate_roll,
  }));
}

apiRouter.post('/admin/ai/compare', requireAdmin, (req, res) => {
  const maxBatch = Math.min(12, Math.max(1, Number(req.body?.batch_limit) || 10));
  const allUnassigned = loadUnassignedStudentsForAI();
  const batch = allUnassigned.slice(0, maxBatch);
  const rooms = getRoomsWithAvailability(false);

  const algorithms: SearchAlgorithm[] = ['A*', 'GBFS', 'UCS', 'BFS'];
  const results = algorithms.map((alg) => runAllocationAlgorithm(alg, batch, rooms, 4000));

  res.json({
    student_count: batch.length,
    total_unassigned: allUnassigned.length,
    available_beds: rooms.reduce((s, r) => s + r.available, 0),
    results,
  });
});

apiRouter.post('/admin/ai/apply', requireAdmin, (req, res) => {
  const algorithm = String(req.body?.algorithm ?? 'A*') as SearchAlgorithm;
  const proposedAssignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];

  if (!['A*', 'GBFS', 'UCS', 'BFS'].includes(algorithm)) {
    res.status(400).json({ error: 'Invalid algorithm.' });
    return;
  }
  if (proposedAssignments.length === 0) {
    res.status(400).json({ error: 'No assignments to commit.' });
    return;
  }

  try {
    const summary = db.transaction(() => {
      let applied = 0;
      let skipped = 0;
      const roomsNow = new Map(getRoomsWithAvailability(false).map((r) => [r.id, { ...r }]));

      for (const item of proposedAssignments) {
        const studentId = Number(item?.student_id);
        const roomId = item?.room_id === null || item?.room_id === undefined ? null : Number(item.room_id);
        if (!studentId || !roomId) {
          skipped++;
          continue;
        }
        const alreadyAllocated = db.prepare('SELECT id FROM allocations WHERE student_id = ? AND active = 1').get(studentId);
        if (alreadyAllocated) {
          skipped++;
          continue;
        }
        const room = roomsNow.get(roomId);
        if (!room || room.available <= 0) {
          skipped++;
          continue;
        }

        room.available--;
        db.prepare("INSERT INTO allocations (student_id, room_id, active, assigned_by) VALUES (?, ?, 1, ?)").run(
          studentId, roomId, `${req.user!.name} (${algorithm})`
        );
        db.prepare(`
          INSERT INTO allocation_history (student_id, old_room_id, new_room_id, action_type, note, actor)
          VALUES (?, NULL, ?, 'AI Allocation', ?, ?)
        `).run(studentId, roomId, `Allocated via ${algorithm} search plan (penalty ${Number(item.penalty) || 0})`, req.user!.name);

        // Close any pending requests for this student cleanly
        db.prepare(`
          UPDATE room_requests SET status = 'Approved', admin_note = ?, decided_by = ?, decided_at = datetime('now')
          WHERE student_id = ? AND status = 'Pending' AND selected_room_id = ?
        `).run(`Fulfilled via ${algorithm} batch allocation`, req.user!.name, studentId, roomId);

        createNotification(
          studentId,
          `Room ${room.room_number} Assigned`,
          `You have been assigned to Room ${room.room_number} via the ${algorithm} allocation plan.`,
          'success'
        );
        applied++;
      }

      if (applied === 0) {
        throw Object.assign(new Error('No valid unassigned students or open beds remained to apply.'), { status: 409 });
      }
      return { applied, skipped };
    })();

    res.json({ ok: true, ...summary });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    res.status(e.status || 500).json({ error: e.message || 'Could not apply allocation plan.' });
  }
});

// ==========================================
// ALLOCATION HISTORY & CSV EXPORT
// ==========================================

apiRouter.get('/admin/history', requireAdmin, (_req, res) => {
  const allocations = db.prepare(`
    SELECT h.id, h.student_id, u.name as student_name, u.roll_number,
      r1.room_number as old_room_number, r2.room_number as new_room_number,
      h.action_type, h.note, h.actor, h.created_at
    FROM allocation_history h
    JOIN users u ON u.id = h.student_id
    LEFT JOIN rooms r1 ON r1.id = h.old_room_id
    LEFT JOIN rooms r2 ON r2.id = h.new_room_id
    ORDER BY h.created_at DESC, h.id DESC
    LIMIT 200
  `).all();

  const swaps = db.prepare(`
    SELECT sh.*,
      ua.name as student_a_name, ua.roll_number as student_a_roll,
      ra1.room_number as a_old_room, ra2.room_number as a_new_room,
      ub.name as student_b_name, ub.roll_number as student_b_roll,
      rb1.room_number as b_old_room, rb2.room_number as b_new_room
    FROM swap_history sh
    JOIN users ua ON ua.id = sh.student_a_id
    JOIN users ub ON ub.id = sh.student_b_id
    JOIN rooms ra1 ON ra1.id = sh.student_a_old_room_id
    JOIN rooms ra2 ON ra2.id = sh.student_a_new_room_id
    JOIN rooms rb1 ON rb1.id = sh.student_b_old_room_id
    JOIN rooms rb2 ON rb2.id = sh.student_b_new_room_id
    ORDER BY sh.created_at DESC, sh.id DESC
    LIMIT 100
  `).all();

  res.json({ allocations, swaps });
});

apiRouter.get('/admin/export/allocations.csv', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT u.roll_number, u.name, u.department, u.year,
      r.room_number, r.block, r.floor, r.room_type,
      CASE WHEN r.has_ac = 1 THEN 'AC' ELSE 'Non-AC' END as ac_status,
      a.assigned_date, a.assigned_by
    FROM allocations a
    JOIN users u ON u.id = a.student_id
    JOIN rooms r ON r.id = a.room_id
    WHERE a.active = 1
    ORDER BY r.block, r.floor, r.room_number, u.roll_number
  `).all() as Array<Record<string, unknown>>;

  const headers = [
    'Roll Number',
    'Student Name',
    'Department',
    'Year',
    'Room Number',
    'Block',
    'Floor',
    'Room Type',
    'AC Status',
    'Assigned Date',
    'Assigned By',
  ];

  const csvLines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) =>
      [
        row.roll_number,
        row.name,
        row.department,
        row.year,
        row.room_number,
        row.block,
        row.floor,
        row.room_type,
        row.ac_status,
        row.assigned_date,
        row.assigned_by,
      ]
        .map(csvEscape)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="approved_hostel_allocations.csv"');
  res.send(csvLines.join('\r\n'));
});
