/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BedDouble,
  Bell,
  Building2,
  CheckSquare,
  ClipboardList,
  Cpu,
  History,
  LayoutDashboard,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api';
import type {
  AdminStudentRecord,
  AllocationHistoryRecord,
  DashboardSummary,
  NotificationRecord,
  RoomRecord,
  RoomRequestRecord,
  SwapApplicationRecord,
  UserProfile,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { PortalLayout, type NavItem } from './components/PortalLayout';
import { LiveAvailabilityView } from './components/LiveAvailabilityView';
import {
  MyRequestsView,
  MyRoomView,
  NotificationsView,
  RequestRoomView,
  RoomSwapView,
  StudentDashboardView,
} from './components/StudentViews';
import {
  AdminAIAllocationView,
  AdminAnalyticsView,
  AdminHistoryView,
  AdminManageRoomsView,
  AdminOverviewView,
  AdminRequestApprovalsView,
  AdminStudentsView,
  AdminSwapApprovalsView,
} from './components/AdminViews';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<string>('dashboard');
  const [refreshing, setRefreshing] = useState(false);

  // Shared state
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [swaps, setSwaps] = useState<SwapApplicationRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Student state
  const [studentRequests, setStudentRequests] = useState<RoomRequestRecord[]>([]);
  const [preselectedRoomId, setPreselectedRoomId] = useState<number | null>(null);

  // Admin state
  const [adminOverview, setAdminOverview] = useState<DashboardSummary | null>(null);
  const [adminRooms, setAdminRooms] = useState<RoomRecord[]>([]);
  const [adminStudents, setAdminStudents] = useState<AdminStudentRecord[]>([]);
  const [adminRequests, setAdminRequests] = useState<RoomRequestRecord[]>([]);
  const [allocationHistory, setAllocationHistory] = useState<AllocationHistoryRecord[]>([]);
  const [swapHistory, setSwapHistory] = useState<Array<Record<string, unknown>>>([]);

  const refreshData = useCallback(async (currentUser: UserProfile | null) => {
    if (!currentUser) return;
    setRefreshing(true);
    try {
      const [meRes, roomsRes, swapsRes, notifRes] = await Promise.all([
        apiRequest<{ user: UserProfile }>('/api/auth/me'),
        apiRequest<{ rooms: RoomRecord[] }>('/api/rooms'),
        apiRequest<{ swaps: SwapApplicationRecord[] }>('/api/swaps'),
        apiRequest<{ notifications: NotificationRecord[]; unread_count: number }>('/api/notifications'),
      ]);

      setUser(meRes.user);
      setRooms(roomsRes.rooms);
      setSwaps(swapsRes.swaps);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unread_count);

      if (currentUser.role === 'student') {
        const reqRes = await apiRequest<{ requests: RoomRequestRecord[] }>('/api/student/requests');
        setStudentRequests(reqRes.requests);
      } else {
        const [ovRes, admRoomsRes, admStudRes, admReqRes, histRes] = await Promise.all([
          apiRequest<DashboardSummary>('/api/admin/overview'),
          apiRequest<{ rooms: RoomRecord[] }>('/api/admin/rooms'),
          apiRequest<{ students: AdminStudentRecord[] }>('/api/admin/students'),
          apiRequest<{ requests: RoomRequestRecord[] }>('/api/admin/requests'),
          apiRequest<{ allocations: AllocationHistoryRecord[]; swaps: Array<Record<string, unknown>> }>('/api/admin/history'),
        ]);
        setAdminOverview(ovRes);
        setAdminRooms(admRoomsRes.rooms);
        setAdminStudents(admStudRes.students);
        setAdminRequests(admReqRes.requests);
        setAllocationHistory(histRes.allocations);
        setSwapHistory(histRes.swaps);
      }
    } catch {
      // Session expired or network hiccup — ignore silent poll errors
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Initial load + 10-second live polling (PDF Section 8: "Polling initially; refresh availability after approved changes")
  useEffect(() => {
    if (!user) return;
    refreshData(user);
    const interval = setInterval(() => {
      refreshData(user);
    }, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  const handleAuthenticated = (authenticatedUser: UserProfile) => {
    setUser(authenticatedUser);
    setActiveView('dashboard');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setActiveView('dashboard');
    setRooms([]);
    setSwaps([]);
    setStudentRequests([]);
    setAdminOverview(null);
  };

  const handleQuickRequestRoom = (room: RoomRecord) => {
    setPreselectedRoomId(room.id);
    setActiveView('request');
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await refreshData(user);
  };

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const studentNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'request', label: 'Request a Room', icon: ClipboardList },
    { id: 'availability', label: 'Live Availability', icon: Building2 },
    { id: 'my-room', label: 'My Room', icon: BedDouble },
    { id: 'swaps', label: 'Room Swap', icon: ArrowLeftRight },
    { id: 'requests', label: 'My Requests', icon: CheckSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
  ];

  const adminNav: NavItem[] = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'rooms', label: 'Manage Rooms', icon: Building2 },
    { id: 'availability', label: 'Live Availability', icon: BedDouble },
    { id: 'students', label: 'Manage Students', icon: Users },
    { id: 'ai', label: 'AI Allocation', icon: Cpu },
    { id: 'requests', label: 'Request Approvals', icon: CheckSquare, badge: adminOverview?.pending_requests },
    { id: 'swaps', label: 'Swap Approvals', icon: ArrowLeftRight, badge: adminOverview?.pending_swaps },
    { id: 'history', label: 'Allocation History', icon: History },
    { id: 'analytics', label: 'Analytics & CSV', icon: BarChart3 },
  ];

  return (
    <PortalLayout
      user={user}
      navItems={user.role === 'admin' ? adminNav : studentNav}
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={handleLogout}
      onRefresh={() => refreshData(user)}
      unreadNotifications={unreadCount}
      refreshing={refreshing}
    >
      {user.role === 'student' ? (
        <>
          {activeView === 'dashboard' && (
            <StudentDashboardView
              user={user}
              rooms={rooms}
              requests={studentRequests}
              onNavigate={setActiveView}
              onQuickRequestRoom={handleQuickRequestRoom}
            />
          )}
          {activeView === 'request' && (
            <RequestRoomView
              rooms={rooms}
              preselectedRoomId={preselectedRoomId}
              onClearPreselect={() => setPreselectedRoomId(null)}
              onSubmitted={() => refreshData(user)}
            />
          )}
          {activeView === 'availability' && (
            <LiveAvailabilityView
              rooms={rooms}
              isStudent={true}
              onQuickRequest={handleQuickRequestRoom}
            />
          )}
          {activeView === 'my-room' && (
            <MyRoomView user={user} onNavigate={setActiveView} />
          )}
          {activeView === 'swaps' && (
            <RoomSwapView
              user={user}
              swaps={swaps}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'requests' && (
            <MyRequestsView
              requests={studentRequests}
              onChanged={() => refreshData(user)}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              onMarkAllRead={handleMarkAllRead}
            />
          )}
        </>
      ) : (
        <>
          {activeView === 'dashboard' && (
            <AdminOverviewView
              overview={adminOverview}
              requests={adminRequests}
              swaps={swaps}
              onNavigate={setActiveView}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'rooms' && (
            <AdminManageRoomsView
              rooms={adminRooms}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'availability' && (
            <LiveAvailabilityView rooms={rooms} isStudent={false} />
          )}
          {activeView === 'students' && (
            <AdminStudentsView
              students={adminStudents}
              rooms={adminRooms}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'ai' && (
            <AdminAIAllocationView onChanged={() => refreshData(user)} />
          )}
          {activeView === 'requests' && (
            <AdminRequestApprovalsView
              requests={adminRequests}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'swaps' && (
            <AdminSwapApprovalsView
              swaps={swaps}
              onChanged={() => refreshData(user)}
            />
          )}
          {activeView === 'history' && (
            <AdminHistoryView
              history={allocationHistory}
              swapHistory={swapHistory}
            />
          )}
          {activeView === 'analytics' && (
            <AdminAnalyticsView overview={adminOverview} />
          )}
        </>
      )}
    </PortalLayout>
  );
}
