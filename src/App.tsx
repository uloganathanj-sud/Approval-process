import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ClipboardList,
  FolderOpen,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Plus,
  Shield,
  Table2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  type AuditHistoryEntry,
  type ColorOption,
  type DashboardAnalytics,
  type DepartmentName,
  type DepartmentRoleRecord,
  type MasterStyleRecord,
  type NotificationRecord,
  type OverallStatus,
  type SessionInfo,
  type TimeframeFilter,
  type WorkspaceUser,
} from './types/plm.ts';
import { plmApi, setAuthRequiredHandler } from './lib/api.ts';
import { IS_GAS, readStyleParam, writeStyleParam } from './lib/platform.ts';
import {
  googleDriveSignIn,
  googleDriveSignOut,
  initDriveAuth,
} from './lib/googleDrive.ts';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.tsx';
import { MasterStyleTable } from './components/MasterStyleTable.tsx';
import { StyleIntakeModal } from './components/StyleIntakeModal.tsx';
import { StyleWorkspaceDrawer } from './components/StyleWorkspaceDrawer.tsx';
import { AuditLogView } from './components/AuditLogView.tsx';
import { DepartmentRolesView } from './components/DepartmentRolesView.tsx';
import { NotificationsDrawer } from './components/NotificationsDrawer.tsx';
import { DriveFilesView } from './components/DriveFilesView.tsx';
import { GoogleSignInButton } from './components/GoogleSignInButton.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { UsersAdminView } from './components/UsersAdminView.tsx';
import { ColorListView } from './components/ColorListView.tsx';

type ActiveSection = 'overview' | 'tracker' | 'queue' | 'audit' | 'roles' | 'drive' | 'users' | 'colors';

export default function App() {
  const [section, setSection] = useState<ActiveSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // User & Directory state
  // Session: identity comes from the server-verified Google sign-in (httpOnly cookie)
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<WorkspaceUser>({
    Email: '',
    Name: '',
    Role: 'Team Member',
    Department: null,
    Title: '',
  });
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [colors, setColors] = useState<ColorOption[]>([]);
  const [departmentRoles, setDepartmentRoles] = useState<DepartmentRoleRecord[]>([]);

  // Core Data state
  const [styles, setStyles] = useState<MasterStyleRecord[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditHistoryEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [notifScope, setNotifScope] = useState<'mine' | 'all'>('mine');

  // Loading & Error state
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Analytics & Tracker Filters
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [monthlyPlan, setMonthlyPlan] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<OverallStatus | 'ALL'>('ALL');
  const [deptFilter, setDeptFilter] = useState<DepartmentName | 'ALL'>('ALL');
  const [seasonFilter, setSeasonFilter] = useState('ALL');
  const [onlyBreached, setOnlyBreached] = useState(false);

  // Google Drive auth state (in-memory token only)
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveAuthLoading, setDriveAuthLoading] = useState(false);

  // Modals & Drawers
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null);
  useEffect(() => {
    readStyleParam((id) => {
      if (id) setSelectedStyleId(id);
    });
  }, []);

  // Check for an existing session on load; any 401 later sends the user back to sign-in.
  useEffect(() => {
    setAuthRequiredHandler(() => setSignedIn(false));
    plmApi
      .getSession()
      .then((info) => {
        setSession(info);
        if (info.user) {
          setCurrentUser(info.user);
          setSignedIn(true);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Could not reach the server.');
        setLoading(false);
      });
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await googleDriveSignIn(session?.allowedDomains?.[0]);
      setDriveUser(res.user);
      setDriveConnected(true);
      const { user } = await plmApi.signIn(res.idToken);
      setCurrentUser(user);
      setSignedIn(true);
    } catch (err) {
      await googleDriveSignOut().catch(() => undefined);
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }, [session]);

  const handleDevSignIn = useCallback(async (email: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { user } = await plmApi.devSignIn(email);
      setCurrentUser(user);
      setSignedIn(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await plmApi.signOut().catch(() => undefined);
    await googleDriveSignOut().catch(() => undefined);
    setDriveUser(null);
    setDriveConnected(false);
    setSignedIn(false);
    setSection('overview');
    plmApi.getSession().then(setSession).catch(() => undefined);
  }, []);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveConnected(true);
      },
      () => {
        setDriveUser(null);
        setDriveConnected(false);
      }
    );
    return unsub;
  }, []);

  const handleDriveSignIn = useCallback(async () => {
    setDriveAuthLoading(true);
    setGlobalError(null);
    try {
      const res = await googleDriveSignIn(session?.allowedDomains?.[0]);
      setDriveUser(res.user);
      setDriveConnected(true);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Google Drive sign-in failed.');
    } finally {
      setDriveAuthLoading(false);
    }
  }, [session]);

  const handleDriveSignOut = useCallback(async () => {
    await googleDriveSignOut();
    setDriveUser(null);
    setDriveConnected(false);
  }, []);

  const loadWorkspaceData = useCallback(
    async (tf: TimeframeFilter, plan: string, nScope: 'mine' | 'all') => {
      setGlobalError(null);
      try {
        const [userRes, rolesRes, stylesRes, analyticsRes, auditRes, notifRes, colorsRes] = await Promise.all([
          plmApi.getUsers(),
          plmApi.getDepartmentRoles(),
          plmApi.getStyles({ timeframe: tf, monthlyPlan: plan }),
          plmApi.getAnalytics({ timeframe: tf, monthlyPlan: plan }),
          plmApi.getAuditLogs(),
          plmApi.getNotifications(nScope),
          plmApi.getColors().catch(() => [] as ColorOption[]),
        ]);
        setCurrentUser(userRes.currentUser);
        setUsers(userRes.users);
        setDepartmentRoles(rolesRes);
        setStyles(stylesRes);
        setAnalytics(analyticsRes);
        setAuditLogs(auditRes);
        setNotifications(notifRes);
        setColors(colorsRes);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!signedIn) return;
    loadWorkspaceData(timeframe, monthlyPlan, notifScope);
  }, [signedIn, loadWorkspaceData, timeframe, monthlyPlan, notifScope]);

  const handleOpenStyle = (styleId: string) => {
    setSelectedStyleId(styleId);
    writeStyleParam(styleId);
  };

  const handleCloseStyle = () => {
    setSelectedStyleId(null);
    writeStyleParam(null);
  };

  const handleStyleUpdated = async () => {
    await loadWorkspaceData(timeframe, monthlyPlan, notifScope);
  };

  const handleDrillDownStatus = (status: OverallStatus | 'ALL') => {
    setStatusFilter(status);
    setDeptFilter('ALL');
    setOnlyBreached(false);
    setSection('tracker');
  };

  const handleDrillDownDepartment = (dept: DepartmentName) => {
    setDeptFilter(dept);
    setStatusFilter('ALL');
    setOnlyBreached(false);
    setSection('tracker');
  };

  // Action Queue tailored to current persona
  const actionQueueStyles = useMemo(() => {
    return styles.filter((s) => {
      if (currentUser.Role === 'Designer') {
        return (
          s.Assigned_Designer.toLowerCase() === currentUser.Email.toLowerCase() &&
          (s.Overall_Status === 'Not Started' || s.Overall_Status === 'Correction Needed')
        );
      }
      if (currentUser.Role === 'Department Head' && currentUser.Department) {
        return s.Overall_Status === 'Pending Approval' && s.Current_Bottleneck === currentUser.Department;
      }
      if (currentUser.Role === 'Planner') {
        return s.Overall_Status === 'Not Started' || s.SLA_Breached;
      }
      return s.Overall_Status === 'Pending Approval' || s.Overall_Status === 'Correction Needed';
    });
  }, [styles, currentUser]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const now = new Date();
    for (let i = -1; i <= 2; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      set.add(d.toLocaleString('en-US', { month: 'long', year: 'numeric' }));
    }
    styles.forEach((s) => set.add(s.Monthly_Plan));
    return Array.from(set).sort((a, b) => Date.parse(`1 ${a}`) - Date.parse(`1 ${b}`));
  }, [styles]);

  const canAddStyle = currentUser.Role === 'Planner' || currentUser.Role === 'Designer' || Boolean(currentUser.Is_Admin);

  const selectedStyle = useMemo(
    () => styles.find((s) => s.Style_ID === selectedStyleId) || null,
    [styles, selectedStyleId]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.Is_Read).length,
    [notifications]
  );

  const navItems: Array<{ id: ActiveSection; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'tracker', label: 'Style Tracker', icon: Table2, count: styles.length },
    { id: 'queue', label: 'Action Queue', icon: ClipboardList, count: actionQueueStyles.length },
    { id: 'audit', label: 'Audit Log', icon: History },
    ...(IS_GAS ? [] : [{ id: 'drive' as ActiveSection, label: 'Google Drive', icon: FolderOpen }]),
    { id: 'roles', label: 'Dept Routing', icon: Shield },
    { id: 'colors', label: 'Color List', icon: Palette },
    ...(currentUser.Is_Admin ? [{ id: 'users' as ActiveSection, label: 'Users', icon: Users }] : []),
  ];

  const activeSectionLabel = navItems.find((n) => n.id === section)?.label ?? 'Overview';

  if (!signedIn && IS_GAS) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <h1 className="text-xl font-bold text-slate-900 font-display">Approval Process</h1>
          <p className="text-sm text-slate-600">
            {!session && !authError
              ? 'Loading…'
              : authError ||
                `Please open this portal while signed in to your ${
                  (session?.allowedDomains ?? []).map((d) => '@' + d).join(' / ') || 'company'
                } Google account.`}
          </p>
        </div>
      </div>
    );
  }

  if (!signedIn) {
    if (!session && !authError) {
      return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>;
    }
    return (
      <LoginScreen
        allowedDomains={session?.allowedDomains ?? []}
        devLogin={Boolean(session?.devLogin)}
        demoUsers={session?.demoUsers ?? []}
        loading={authLoading}
        error={authError}
        onGoogleSignIn={handleSignIn}
        onDevSignIn={handleDevSignIn}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 justify-between">
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center">
            <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              Approval Process
            </span>
          </div>

          <nav className="p-3 space-y-1" aria-label="Workspace sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isActive ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                Alerts &amp; Inbox
              </span>
              {unreadCount > 0 && (
                <span className="font-mono text-xs tabular-nums font-semibold text-blue-700">
                  {unreadCount} new
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* Signed-in user */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
            <span className="truncate">{currentUser.Name}</span>
          </div>
          <div className="text-[11px] text-slate-500 leading-snug">
            <div>
              {currentUser.Role}
              {currentUser.Department ? ` · ${currentUser.Department}` : ''}
            </div>
            <div className="font-mono truncate">{currentUser.Email}</div>
          </div>

          {!IS_GAS && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/40">
          <div className="w-72 bg-white h-full flex flex-col justify-between border-r border-slate-200">
            <div>
              <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-lg font-bold tracking-tight text-slate-900 font-display">
                  Approval Process
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-500"
                  aria-label="Close navigation menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="p-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md ${
                        section === item.id ? 'bg-slate-900 text-white' : 'text-slate-700'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      {typeof item.count === 'number' && (
                        <span className="font-mono text-xs tabular-nums">{item.count}</span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md text-slate-700"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Bell className="w-4 h-4" />
                    Alerts &amp; Inbox
                  </span>
                  {unreadCount > 0 && <span className="font-mono text-xs text-blue-700">{unreadCount}</span>}
                </button>
              </nav>
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2">
              <div className="text-xs font-semibold text-slate-900">{currentUser.Name}</div>
              <div className="text-[11px] text-slate-500 font-mono truncate">{currentUser.Email}</div>
              {!IS_GAS && (
                <button type="button" onClick={handleSignOut} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 sticky top-0 z-30">
          {/* Zone 1: Single-line workspace context */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
              {activeSectionLabel}
            </span>
          </div>

          {/* Zone 2: 4-5 single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setSection('overview')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                section === 'overview' ? 'text-slate-900 border-b-2 border-slate-900' : ''
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setSection('tracker')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                section === 'tracker' ? 'text-slate-900 border-b-2 border-slate-900' : ''
              }`}
            >
              Tracker
            </button>
            <button
              type="button"
              onClick={() => setSection('queue')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                section === 'queue' ? 'text-slate-900 border-b-2 border-slate-900' : ''
              }`}
            >
              Action Queue
            </button>
            <button
              type="button"
              onClick={() => setSection('audit')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                section === 'audit' ? 'text-slate-900 border-b-2 border-slate-900' : ''
              }`}
            >
              Audit Log
            </button>
            {!IS_GAS && (
              <button
                type="button"
                onClick={() => setSection('drive')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                  section === 'drive' ? 'text-slate-900 border-b-2 border-slate-900' : ''
                }`}
              >
                Google Drive
              </button>
            )}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            {canAddStyle ? (
              <button
                type="button"
                onClick={() => setIntakeModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Style
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                Alerts ({unreadCount})
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto space-y-6">
          {globalError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => loadWorkspaceData(timeframe, monthlyPlan, notifScope)}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Contextual Role Banner (Subtle hairline bar showing current permissions & pending alerts) */}
          <div className="bg-white border border-slate-200 rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-600">
              <span>
                Signed in as <strong className="text-slate-900">{currentUser.Name}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>{currentUser.Title}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-700">
                {currentUser.Role === 'Planner' && 'Can create style intakes & configure SLA routing'}
                {currentUser.Role === 'Designer' && 'Can enter colorways & submit V1 / revised Techpacks'}
                {currentUser.Role === 'Department Head' &&
                  `Exclusive sign-off authority for ${currentUser.Department}`}
                {currentUser.Role === 'Team Member' && 'View-only tracker access & @mention collaboration'}
                {currentUser.Listed === false && ' (not in the Users list — ask an admin for a role)'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              {IS_GAS ? null : driveConnected && driveUser ? (
                <button
                  type="button"
                  onClick={() => setSection('drive')}
                  className="font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  Drive Connected ({driveUser.email})
                </button>
              ) : (
                <GoogleSignInButton
                  onClick={handleDriveSignIn}
                  loading={driveAuthLoading}
                  label="Connect Google Drive"
                />
              )}
              {actionQueueStyles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSection('queue')}
                  className="font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  {actionQueueStyles.length} style{actionQueueStyles.length === 1 ? '' : 's'} awaiting your action
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Inbox ({unreadCount} unread)
              </button>
            </div>
          </div>

          {section === 'overview' && (
            <div className="space-y-6">
              <AnalyticsDashboard
                analytics={analytics}
                loading={loading}
                timeframe={timeframe}
                monthlyPlan={monthlyPlan}
                availableMonths={availableMonths}
                onTimeframeChange={setTimeframe}
                onMonthlyPlanChange={setMonthlyPlan}
                onDrillDownStatus={handleDrillDownStatus}
                onDrillDownDepartment={handleDrillDownDepartment}
                onOpenStyle={handleOpenStyle}
              />

              <MasterStyleTable
                styles={styles}
                loading={loading}
                searchQuery={searchQuery}
                statusFilter={statusFilter}
                deptFilter={deptFilter}
                seasonFilter={seasonFilter}
                onlyBreached={onlyBreached}
                onSearchChange={setSearchQuery}
                onStatusFilterChange={setStatusFilter}
                onDeptFilterChange={setDeptFilter}
                onSeasonFilterChange={setSeasonFilter}
                onOnlyBreachedChange={setOnlyBreached}
                onOpenStyle={handleOpenStyle}
                onOpenIntake={() => setIntakeModalOpen(true)}
                canCreateIntake={canAddStyle}
              />
            </div>
          )}

          {section === 'tracker' && (
            <MasterStyleTable
              styles={styles}
              loading={loading}
              searchQuery={searchQuery}
              statusFilter={statusFilter}
              deptFilter={deptFilter}
              seasonFilter={seasonFilter}
              onlyBreached={onlyBreached}
              onSearchChange={setSearchQuery}
              onStatusFilterChange={setStatusFilter}
              onDeptFilterChange={setDeptFilter}
              onSeasonFilterChange={setSeasonFilter}
              onOnlyBreachedChange={setOnlyBreached}
              onOpenStyle={handleOpenStyle}
              onOpenIntake={() => setIntakeModalOpen(true)}
              canCreateIntake={canAddStyle}
            />
          )}

          {section === 'queue' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">
                  My Action Queue ({currentUser.Role}
                  {currentUser.Department ? ` · ${currentUser.Department}` : ''})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Styles directly awaiting Techpack submission, revision, or department sign-off by {currentUser.Name}.
                </p>
              </div>
              <MasterStyleTable
                styles={actionQueueStyles}
                loading={loading}
                searchQuery={searchQuery}
                statusFilter="ALL"
                deptFilter="ALL"
                seasonFilter="ALL"
                onlyBreached={false}
                onSearchChange={setSearchQuery}
                onStatusFilterChange={setStatusFilter}
                onDeptFilterChange={setDeptFilter}
                onSeasonFilterChange={setSeasonFilter}
                onOnlyBreachedChange={setOnlyBreached}
                onOpenStyle={handleOpenStyle}
                onOpenIntake={() => setIntakeModalOpen(true)}
                canCreateIntake={canAddStyle}
              />
            </div>
          )}

          {section === 'audit' && (
            <AuditLogView
              logs={auditLogs}
              loading={loading}
              onOpenStyle={handleOpenStyle}
            />
          )}

          {section === 'drive' && !IS_GAS && (
            <DriveFilesView
              driveUser={driveUser}
              driveConnected={driveConnected}
              onSignIn={handleDriveSignIn}
              onSignOut={handleDriveSignOut}
            />
          )}

          {section === 'users' && (
            <UsersAdminView
              users={users}
              currentUser={currentUser}
              allowedDomains={session?.allowedDomains ?? []}
              onUpdated={(updated) => setUsers(updated)}
            />
          )}

          {section === 'colors' && (
            <ColorListView colors={colors} currentUser={currentUser} onUpdated={setColors} />
          )}

          {section === 'roles' && (
            <DepartmentRolesView
              roles={departmentRoles}
              currentUser={currentUser}
              onUpdated={(updated) => setDepartmentRoles(updated)}
            />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <StyleIntakeModal
        open={intakeModalOpen}
        users={users}
        currentUser={currentUser}
        colors={colors}
        onClose={() => setIntakeModalOpen(false)}
        onCreated={async (created) => {
          await loadWorkspaceData(timeframe, monthlyPlan, notifScope);
          handleOpenStyle(created.Style_ID);
        }}
      />

      <StyleWorkspaceDrawer
        style={selectedStyle}
        currentUser={currentUser}
        users={users}
        colors={colors}
        departmentRoles={departmentRoles}
        driveConnected={IS_GAS || driveConnected}
        onDriveSignIn={handleDriveSignIn}
        onClose={handleCloseStyle}
        onUpdated={handleStyleUpdated}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={notifications}
        scope={notifScope}
        canViewAll={Boolean(currentUser.Is_Admin)}
        onScopeChange={setNotifScope}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={async (id) => {
          await plmApi.markNotificationRead(id);
          setNotifications((prev) =>
            prev.map((n) => (n.Notification_ID === id ? { ...n, Is_Read: true } : n))
          );
        }}
        onMarkAllRead={async () => {
          await plmApi.markAllNotificationsRead();
          setNotifications((prev) => prev.map((n) => ({ ...n, Is_Read: true })));
        }}
        onOpenStyle={handleOpenStyle}
      />
    </div>
  );
}
