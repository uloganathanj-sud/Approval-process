import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ClipboardList,
  FolderOpen,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  Plus,
  Shield,
  Sun,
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
  type WorkspaceUser,
  DEPARTMENTS,
  DEPARTMENT_LABELS,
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
import { PeriodFilter } from './components/PeriodFilter.tsx';
import { StyleListPanel } from './components/StyleListPanel.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { LogoLoader, LoaderOverlay } from './components/LogoLoader.tsx';
import { BRAND_NAME } from './lib/brand.ts';
import {
  describePeriod,
  isFiltered,
  matchingPlans,
  monthCounts,
  planMatches,
  selectedMonths,
  yearsOf,
  type PeriodState,
} from './lib/period.ts';

type Theme = 'dark' | 'light';

function readTheme(): Theme {
  try {
    return window.localStorage.getItem('ap-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

type ActiveSection = 'overview' | 'tracker' | 'queue' | 'audit' | 'roles' | 'drive' | 'users' | 'colors';

export default function App() {
  const [section, setSection] = useState<ActiveSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem('ap-theme', theme);
    } catch {
      /* storage blocked: the theme just is not remembered */
    }
  }, [theme]);

  // User & Directory state
  // Session: identity comes from the server-verified Google sign-in (httpOnly cookie)
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [me, setMe] = useState<WorkspaceUser>({
    Email: '',
    Name: '',
    Role: 'Team Member',
    Department: null,
    Title: '',
  });
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [colors, setColors] = useState<ColorOption[]>([]);
  const [departmentRoles, setDepartmentRoles] = useState<DepartmentRoleRecord[]>([]);

  // Admins can preview the portal the way a designer or a department head sees it.
  // Only the screen changes: every action still runs as the signed-in admin.
  const [viewAs, setViewAs] = useState('');
  const viewAsOptions = useMemo(
    () => [
      ...DEPARTMENTS.map((d) => ({ id: `dept:${d}`, label: `${DEPARTMENT_LABELS[d]} head` })),
      { id: 'Designer', label: 'Designer' },
      { id: 'Planner', label: 'Planner' },
      { id: 'Team Member', label: 'Team member (view only)' },
    ],
    []
  );
  const currentUser = useMemo<WorkspaceUser>(() => {
    if (!viewAs || !me.Is_Admin) return me;
    if (viewAs.startsWith('dept:')) {
      const dept = viewAs.slice(5) as DepartmentName;
      const head = departmentRoles.find((r) => r.Department_Name === dept)?.Head_Approver_Email || '';
      const known = users.find((u) => u.Email.toLowerCase() === head.toLowerCase());
      return {
        Email: head || me.Email,
        Name: known?.Name || `${DEPARTMENT_LABELS[dept]} head`,
        Role: 'Department Head',
        Department: dept,
        Title: `${DEPARTMENT_LABELS[dept]} head (preview)`,
        Is_Admin: false,
      };
    }
    if (viewAs === 'Designer') {
      const designer = users.find((u) => u.Role === 'Designer');
      return {
        Email: designer?.Email || me.Email,
        Name: designer?.Name || 'Designer',
        Role: 'Designer',
        Department: null,
        Title: 'Designer (preview)',
        Is_Admin: false,
      };
    }
    return { ...me, Role: viewAs as WorkspaceUser['Role'], Department: null, Title: `${viewAs} (preview)`, Is_Admin: false };
  }, [viewAs, me, users, departmentRoles]);
  const previewing = currentUser !== me;

  // Core Data state
  const [styles, setStyles] = useState<MasterStyleRecord[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditHistoryEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [notifScope, setNotifScope] = useState<'mine' | 'all'>('mine');

  // Loading & Error state
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const analyticsRequest = useRef(0);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Analytics & Tracker Filters
  const [period, setPeriod] = useState<PeriodState>({ year: 'ALL', view: 'months', month: null, season: null });
  const periodTouched = useRef(false);
  const changePeriod = useCallback((next: PeriodState) => {
    periodTouched.current = true;
    setPeriod(next);
  }, []);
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
          setMe(info.user);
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
      setMe(user);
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
      setMe(user);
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

  const loadWorkspaceData = useCallback(async (nScope: 'mine' | 'all') => {
    setGlobalError(null);
    try {
      const [userRes, rolesRes, stylesRes, auditRes, notifRes, colorsRes] = await Promise.all([
        plmApi.getUsers(),
        plmApi.getDepartmentRoles(),
        plmApi.getStyles({ timeframe: 'all' }),
        plmApi.getAuditLogs(),
        plmApi.getNotifications(nScope),
        plmApi.getColors().catch(() => [] as ColorOption[]),
      ]);
      setMe(userRes.currentUser);
      setUsers(userRes.users);
      setDepartmentRoles(rolesRes);
      setStyles(stylesRes);
      setAuditLogs(auditRes);
      setNotifications(notifRes);
      setColors(colorsRes);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Every Monthly_Plan value, the years in them, and the plans the period picks.
  const allPlans = useMemo(() => styles.map((s) => s.Monthly_Plan || ''), [styles]);
  const years = useMemo(() => yearsOf(allPlans), [allPlans]);
  const planParam = useMemo(() => {
    if (!isFiltered(period)) return 'ALL';
    const plans = matchingPlans(allPlans, period);
    return plans.length ? plans.join(',') : '__none__';
  }, [allPlans, period]);

  // Start on the current year once the styles are in (unless the user already picked).
  useEffect(() => {
    if (periodTouched.current || !years.length) return;
    const thisYear = String(new Date().getFullYear());
    const start = years.includes(thisYear) ? thisYear : years[years.length - 1];
    periodTouched.current = true;
    setPeriod((p) => ({ ...p, year: start }));
  }, [years]);

  const loadAnalytics = useCallback(async (plan: string) => {
    const id = ++analyticsRequest.current;
    setAnalyticsLoading(true);
    try {
      const res = await plmApi.getAnalytics({ timeframe: 'all', monthlyPlan: plan });
      if (id === analyticsRequest.current) setAnalytics(res);
    } catch (err) {
      if (id === analyticsRequest.current)
        setGlobalError(err instanceof Error ? err.message : 'Unable to load the dashboard.');
    } finally {
      if (id === analyticsRequest.current) setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    loadWorkspaceData(notifScope);
  }, [signedIn, loadWorkspaceData, notifScope]);

  useEffect(() => {
    if (!signedIn || loading) return;
    loadAnalytics(planParam);
  }, [signedIn, loading, loadAnalytics, planParam]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadWorkspaceData(notifScope), loadAnalytics(planParam)]);
  }, [loadWorkspaceData, loadAnalytics, notifScope, planParam]);

  const handleOpenStyle = (styleId: string) => {
    setSelectedStyleId(styleId);
    writeStyleParam(styleId);
  };

  const handleCloseStyle = () => {
    setSelectedStyleId(null);
    writeStyleParam(null);
  };

  const handleStyleUpdated = async () => {
    await refreshAll();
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
  const periodStyles = useMemo(
    () => (isFiltered(period) ? styles.filter((s) => planMatches(s.Monthly_Plan || '', period)) : styles),
    [styles, period]
  );

  // A style the designer has not started (no techpack V1 yet) is only seen by the planners, admins
  // and its own designer; approvers and team members see a style once the techpack is in.
  const seesAllNotStarted = Boolean(currentUser.Is_Admin) || currentUser.Role === 'Planner';
  const visibleStyles = useMemo(
    () =>
      seesAllNotStarted
        ? periodStyles
        : periodStyles.filter(
            (s) =>
              s.Overall_Status !== 'Not Started' ||
              (currentUser.Role === 'Designer' && s.Assigned_Designer.toLowerCase() === currentUser.Email.toLowerCase())
          ),
    [periodStyles, seesAllNotStarted, currentUser]
  );
  const notStartedStyles = useMemo(
    () =>
      visibleStyles
        .filter((s) => s.Overall_Status === 'Not Started')
        .sort((a, b) => (a.Created_Date || '').localeCompare(b.Created_Date || '')),
    [visibleStyles]
  );
  // Sent back for a fix: a designer sees their own, everyone else all of them. Waiting longest first.
  const correctionStyles = useMemo(
    () =>
      visibleStyles
        .filter(
          (s) =>
            s.Overall_Status === 'Correction Needed' &&
            (currentUser.Role !== 'Designer' || s.Assigned_Designer.toLowerCase() === currentUser.Email.toLowerCase())
        )
        .sort((a, b) => (a.Last_Updated || '').localeCompare(b.Last_Updated || '')),
    [visibleStyles, currentUser]
  );

  const actionQueueStyles = useMemo(() => {
    return visibleStyles.filter((s) => {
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
  }, [visibleStyles, currentUser]);

  const yearMonthCounts = useMemo(() => monthCounts(allPlans, period.year), [allPlans, period.year]);
  const pickMonthFromChart = (m: number) => {
    // Clicking a bar picks that month (inside the open season when the month belongs to it).
    const inSeason = period.view === 'seasons' && period.season !== null && selectedMonths({ ...period, month: null })?.includes(m);
    changePeriod(
      inSeason
        ? { ...period, month: period.month === m ? null : m }
        : { ...period, view: 'months', season: null, month: period.month === m && period.view === 'months' ? null : m }
    );
  };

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
    { id: 'tracker', label: 'Style Tracker', icon: Table2, count: visibleStyles.length },
    { id: 'queue', label: 'Action Queue', icon: ClipboardList, count: actionQueueStyles.length },
    { id: 'audit', label: 'Audit Log', icon: History },
    ...(IS_GAS ? [] : [{ id: 'drive' as ActiveSection, label: 'Google Drive', icon: FolderOpen }]),
    { id: 'roles', label: 'Dept Routing', icon: Shield },
    { id: 'colors', label: 'Color List', icon: Palette },
    ...(me.Is_Admin && !previewing ? [{ id: 'users' as ActiveSection, label: 'Users', icon: Users }] : []),
  ];

  const activeSectionLabel = navItems.find((n) => n.id === section)?.label ?? 'Overview';

  const themeToggle = (
    <button
      type="button"
      onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:text-slate-900 hover:border-blue-500 bg-panel transition-colors cursor-pointer whitespace-nowrap"
    >
      {theme === 'dark' ? <Sun className="w-3.5 h-3.5" aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" aria-hidden="true" />}
      {theme === 'dark' ? 'Light' : 'Dark'}
    </button>
  );

  if (!signedIn && IS_GAS) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="app-backdrop" aria-hidden="true" />
        <div className="relative max-w-md w-full bg-panel border border-slate-200 rounded-2xl p-8 text-center space-y-4 card-edge">
          {!session && !authError ? (
            <LogoLoader label="Opening the portal…" />
          ) : (
            <>
              <div className="flex justify-center">
                <BrandMark size={52} />
              </div>
              <h1 className="text-xl font-bold text-slate-900">{BRAND_NAME}</h1>
              <p className="text-sm text-slate-600">
                {authError ||
                  `Please open this portal while signed in to your ${
                    (session?.allowedDomains ?? []).map((d) => '@' + d).join(' / ') || 'company'
                  } Google account.`}
              </p>
              {authError && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-brand text-on-brand cursor-pointer"
                >
                  Reload
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  if (!signedIn) {
    if (!session && !authError) {
      return (
        <div className="min-h-screen grid place-items-center">
          <div className="app-backdrop" aria-hidden="true" />
          <LogoLoader label="Opening the portal…" />
        </div>
      );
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

  const renderNav = (onPick?: () => void) => (
    <nav className="px-3 py-2 space-y-1" aria-label="Workspace sections">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = section === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => {
              setSection(item.id);
              onPick?.();
            }}
            className={`sidebar-link ${isActive ? 'active' : ''} w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer`}
          >
            <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {item.label}
            </span>
            {typeof item.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums px-1.5 rounded ${
                  isActive ? 'bg-brand text-on-brand' : 'sidebar-chip'
                }`}
              >
                {item.count.toLocaleString()}
              </span>
            )}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => {
          setNotificationsOpen(true);
          onPick?.();
        }}
        className="sidebar-link w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
          <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
          Alerts &amp; Inbox
        </span>
        {unreadCount > 0 && (
          <span className="font-mono text-[11px] tabular-nums px-1.5 rounded bg-brand text-on-brand">{unreadCount}</span>
        )}
      </button>
    </nav>
  );

  const sidebarUser = (
    <div className="m-3 p-3 rounded-xl border sidebar-line sidebar-card space-y-1.5">
      <div className="flex items-center gap-2 text-xs font-semibold sidebar-strong">
        <UserCheck className="w-3.5 h-3.5 text-[var(--t-brand)] shrink-0" aria-hidden="true" />
        <span className="truncate">{me.Name}</span>
      </div>
      <div className="text-[11px] leading-snug">
        {me.Role}
        {me.Is_Admin ? ' · Admin' : ''}
        {me.Department ? ` · ${me.Department}` : ''}
      </div>
      <div className="text-[11px] font-mono truncate opacity-80">{me.Email}</div>
      {me.Is_Admin && (
        <label className="block pt-1.5">
          <span className="block text-[10px] uppercase tracking-[0.16em] mb-1">View as</span>
          <select
            value={viewAs}
            onChange={(e) => {
              setViewAs(e.target.value);
              setSection('queue');
            }}
            aria-label="View the portal as"
            className="w-full text-xs rounded-md px-2 py-1.5 bg-panel border border-slate-200 text-slate-900 cursor-pointer"
          >
            <option value="">Me (admin)</option>
            {viewAsOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!IS_GAS && (
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-1.5 text-xs font-medium sidebar-hover cursor-pointer pt-1"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Sign out
        </button>
      )}
    </div>
  );

  const sidebarBrand = (
    <div className="flex items-center gap-3">
      <BrandMark size={36} />
      <div className="leading-tight">
        <div className="text-[14px] font-bold sidebar-strong font-display leading-tight">{BRAND_NAME}</div>
        <div className="text-[10px] uppercase tracking-[0.18em]">Pre-production</div>
      </div>
    </div>
  );

  const showPeriod = section === 'overview' || section === 'tracker' || section === 'queue';

  const trackerTable = (rows: MasterStyleRecord[], queue = false) => (
    <div className="relative">
      <LoaderOverlay show={loading} label="Loading styles…" />
      <MasterStyleTable
        styles={rows}
        loading={false}
        searchQuery={searchQuery}
        statusFilter={queue ? 'ALL' : statusFilter}
        deptFilter={queue ? 'ALL' : deptFilter}
        seasonFilter={queue ? 'ALL' : seasonFilter}
        onlyBreached={queue ? false : onlyBreached}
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
  );

  return (
    <div className="min-h-screen flex text-slate-900">
      <div className="app-backdrop" aria-hidden="true" />

      {/* Desktop sidebar */}
      <aside className="sidebar hidden lg:flex lg:flex-col w-64 shrink-0 justify-between sticky top-0 h-screen z-10">
        <div className="overflow-y-auto">
          <div className="h-16 px-5 flex items-center border-b sidebar-line">{sidebarBrand}</div>
          {renderNav()}
        </div>
        {sidebarUser}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/60">
          <div className="sidebar w-72 h-full flex flex-col justify-between">
            <div className="overflow-y-auto">
              <div className="h-16 px-5 flex items-center justify-between border-b sidebar-line">
                {sidebarBrand}
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 sidebar-hover"
                  aria-label="Close navigation menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {renderNav(() => setMobileMenuOpen(false))}
            </div>
            {sidebarUser}
          </div>
          <button
            type="button"
            className="flex-1"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main column */}
      <div className="relative z-[1] flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 bg-panel/80 backdrop-blur border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap font-display">
                {activeSectionLabel}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 truncate">
                {showPeriod ? describePeriod(period) : `${currentUser.Name} · ${currentUser.Title || currentUser.Role}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actionQueueStyles.length > 0 && (
              <button
                type="button"
                onClick={() => setSection('queue')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-blue-700 hover:text-blue-900 cursor-pointer whitespace-nowrap"
              >
                {actionQueueStyles.length.toLocaleString()} awaiting you
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label={`Inbox, ${unreadCount} unread`}
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-panel text-slate-700 hover:border-blue-500 cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-brand text-on-brand text-[10px] font-bold grid place-items-center">
                  {unreadCount}
                </span>
              )}
            </button>
            {themeToggle}
            {canAddStyle && (
              <button
                type="button"
                onClick={() => setIntakeModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-on-brand bg-brand hover:bg-brand-strong shadow-brand rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Style
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {previewing && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-800">
              <span>
                <strong>Preview:</strong> you are seeing the portal as <strong>{currentUser.Title.replace(' (preview)', '')}</strong>
                {currentUser.Email !== me.Email ? ` (${currentUser.Email})` : ''}. Buttons still act as you, so approvals for
                another person are refused.
              </span>
              <button type="button" onClick={() => setViewAs('')} className="font-semibold underline cursor-pointer">
                Back to my view
              </button>
            </div>
          )}

          {globalError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
              <span>{globalError}</span>
              <button type="button" onClick={refreshAll} className="text-xs font-semibold underline cursor-pointer">
                Retry
              </button>
            </div>
          )}

          {(currentUser.Listed === false || (!IS_GAS && !driveConnected)) && (
            <div className="bg-panel border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                {currentUser.Listed === false
                  ? 'You are not in the Users list yet — ask an admin for a role. You can still view the tracker.'
                  : 'Connect Google Drive to upload techpacks and images.'}
              </span>
              {!IS_GAS && !driveConnected && (
                <GoogleSignInButton onClick={handleDriveSignIn} loading={driveAuthLoading} label="Connect Google Drive" />
              )}
            </div>
          )}

          {showPeriod && (
            <div className="relative">
              <PeriodFilter
                period={period}
                years={years}
                plans={allPlans}
                shownCount={visibleStyles.length}
                onChange={changePeriod}
              />
            </div>
          )}

          {section === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
                <div className="min-w-0">
                  <AnalyticsDashboard
                    analytics={analytics}
                    styles={visibleStyles}
                    loading={loading || (!analytics && analyticsLoading)}
                    refreshing={analyticsLoading && Boolean(analytics)}
                    monthCounts={yearMonthCounts}
                    pickedMonths={isFiltered(period) ? selectedMonths(period) : null}
                    sparkLabel={period.year === 'ALL' ? 'all years' : period.year}
                    onPickMonth={pickMonthFromChart}
                    onDrillDownStatus={handleDrillDownStatus}
                    onDrillDownDepartment={handleDrillDownDepartment}
                    onOpenStyle={handleOpenStyle}
                  />
                </div>
                <aside className="space-y-4 xl:sticky xl:top-4" aria-label="Styles to act on">
                  {(seesAllNotStarted || currentUser.Role === 'Designer') && (
                    <StyleListPanel
                      kind="not-started"
                      styles={notStartedStyles}
                      mineOnly={!seesAllNotStarted}
                      onOpenStyle={handleOpenStyle}
                      onShowAll={() => handleDrillDownStatus('Not Started')}
                    />
                  )}
                  <StyleListPanel
                    kind="correction"
                    styles={correctionStyles}
                    mineOnly={currentUser.Role === 'Designer'}
                    onOpenStyle={handleOpenStyle}
                    onShowAll={() => handleDrillDownStatus('Correction Needed')}
                  />
                </aside>
              </div>
              {trackerTable(visibleStyles)}
            </div>
          )}

          {section === 'tracker' && trackerTable(visibleStyles)}

          {section === 'queue' && (
            <div className="space-y-4">
              <div className="bg-panel border border-slate-200 rounded-xl px-5 py-4 card-edge">
                <h2 className="text-base font-bold text-slate-900">
                  My Action Queue ({currentUser.Role}
                  {currentUser.Department ? ` · ${currentUser.Department}` : ''})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Styles waiting for {currentUser.Name}: techpack submission, revision, or your department&apos;s sign-off.
                </p>
              </div>
              {trackerTable(actionQueueStyles, true)}
            </div>
          )}

          {section === 'audit' && (
            <AuditLogView logs={auditLogs} loading={loading} onOpenStyle={handleOpenStyle} />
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
              currentUser={me}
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
          await refreshAll();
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
        canViewAll={Boolean(me.Is_Admin)}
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
