import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Bell, Search, User, Moon, Sun, Check, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/useTheme";
import { useNotifications } from "@/hooks/useNotifications";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { navSectionFromPath } from "@/lib/uiPalette";
import { useAuth } from "@/hooks/useAuth";
import {
  markTaskNotificationsRead,
  taskNotificationsFor,
  TASK_NOTIFICATIONS_CHANGED_EVENT,
} from "@/lib/taskNotifications";
import { ensureMonthlyPayrollAutoDeposit } from "@/lib/payrollStorage";
import { employeesNeedingContractRenewal, markRenewalAlertSent, shouldNotifyRenewal } from "@/lib/contractRenewalAlerts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VoiceQuickSearchButton } from "@/components/VoiceQuickSearchButton";
import { CloudSyncBridge } from "@/components/CloudSyncBridge";
import { isTemnaMobileApp, setMobileHeavySync } from "@/lib/mobileAppShell";
import { SiteFooter } from "@/components/SiteFooter";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { readBusinessRaw } from "@/lib/erpStore";

const AiFloatingChat = lazy(() =>
  import("@/components/ai/AiFloatingChat").then((m) => ({ default: m.AiFloatingChat })),
);

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const { notifications, markAsRead, markAllAsRead, unreadCount, addNotification } = useNotifications();
  const { signOut, roles, displayEmail, demoSession, isAuthenticated, isManager, isAdmin, isHrStaff, isEmployeePortal, employeeId } =
    useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navSection = navSectionFromPath(pathname);
  useEffect(() => {
    document.documentElement.setAttribute("data-nav-section", navSection);
    return () => document.documentElement.removeAttribute("data-nav-section");
  }, [navSection]);
  const taskViewer = useMemo(
    () => ({ isAdmin: (isAdmin || isHrStaff) && !isEmployeePortal, employeeId }),
    [isAdmin, isHrStaff, isEmployeePortal, employeeId],
  );
  const [taskNotifs, setTaskNotifs] = useState(() => {
    try {
      return taskNotificationsFor(taskViewer);
    } catch {
      return [];
    }
  });
  useEffect(() => {
    const reload = () => {
      try {
        setTaskNotifs(taskNotificationsFor(taskViewer));
      } catch {
        setTaskNotifs([]);
      }
    };
    reload();
    window.addEventListener(TASK_NOTIFICATIONS_CHANGED_EVENT, reload);
    window.addEventListener("erp-cloud-data-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(TASK_NOTIFICATIONS_CHANGED_EVENT, reload);
      window.removeEventListener("erp-cloud-data-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, [taskViewer]);
  const taskUnread = taskNotifs.filter((n) => !n.read).length;
  const totalUnread = unreadCount + taskUnread;

  const slimMobile = isTemnaMobileApp();

  useEffect(() => {
    if (!slimMobile) return;
    const heavy = pathname.startsWith("/warehouse") || pathname.startsWith("/stocktake");
    setMobileHeavySync(heavy);
    if (!heavy) return;
    void import("@/lib/cloudSync").then((m) => m.pullCloudData(true)).catch(() => undefined);
  }, [slimMobile, pathname]);

  useEffect(() => {
    if (!isAuthenticated || isEmployeePortal || slimMobile) return;
    try {
      ensureMonthlyPayrollAutoDeposit();
    } catch {
      /* employee/low-storage devices must not crash the shell */
    }
  }, [isAuthenticated, isEmployeePortal, slimMobile]);

  useEffect(() => {
    if (!isAuthenticated || !isManager || slimMobile) return;
    employeesNeedingContractRenewal(30).forEach((emp) => {
      if (!shouldNotifyRenewal(emp.id)) return;
      addNotification({
        title: "تجديد عقد موظف",
        message: `${emp.name} — ينتهي العقد ${emp.contractEndDate}`,
        type: "warning",
      });
      markRenewalAlertSent(emp.id);
    });
  }, [isAuthenticated, isManager, slimMobile, addNotification]);

  useEffect(() => {
    if (!isAuthenticated || isEmployeePortal || slimMobile) return;
    try {
      const raw = readBusinessRaw("erp_inventory_v1");
      if (!raw) return;
      const rows = JSON.parse(raw) as { name?: string; qty?: number; minQty?: number; status?: string }[];
      if (!Array.isArray(rows)) return;
      const key = "erp_low_stock_notified_v1";
      const stored = localStorage.getItem(key) || "[]";
      const parsed = stored.length > 20_000 ? [] : (JSON.parse(stored) as string[]);
      const notified = new Set<string>(Array.isArray(parsed) ? parsed.slice(-200) : []);
      let changed = false;
      for (const r of rows) {
        const qty = Number(r.qty) || 0;
        const min = Number(r.minQty) || 0;
        const id = `${r.name}|${min}`;
        const low = r.status === "low_stock" || (min > 0 && qty > 0 && qty <= min) || qty <= 0;
        if (!low) continue;
        if (notified.has(id)) continue;
        addNotification({
          title: qty <= 0 ? "نفاد مخزون" : "تنبيه كمية منخفضة",
          message: `${r.name || "صنف"} — المتاح ${qty}${min ? ` (حد التنبيه ${min})` : ""}`,
          type: qty <= 0 ? "error" : "warning",
        });
        notified.add(id);
        changed = true;
      }
      if (changed) localStorage.setItem(key, JSON.stringify([...notified]));
    } catch {
      /* ignore */
    }
  }, [isAuthenticated, isEmployeePortal, slimMobile, addNotification]);

  const typeColors: Record<string, string> = {
    info: "bg-info",
    success: "bg-success",
    warning: "bg-warning",
    error: "bg-destructive",
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0" data-nav-section={navSection}>
          <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-sky-100/80 bg-white/90 px-4 backdrop-blur no-print dark:bg-card/90">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
              <div className="relative hidden md:block">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="بحث..."
                  className="w-64 rounded-full border-0 bg-slate-100/80 pr-9 focus-visible:ring-1 dark:bg-muted/50"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <VoiceQuickSearchButton />
              <Button variant="ghost" size="icon" onClick={toggleTheme} className="text-muted-foreground hover:text-foreground">
                {theme === "light" ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
              </Button>

              {/* Notifications Bell */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground relative">
                    <Bell className="h-5 w-5" />
                    {totalUnread > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-destructive text-destructive-foreground rounded-full text-[10px] font-bold flex items-center justify-center px-1">
                        {totalUnread}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="end" sideOffset={8}>
                  <div className="flex items-center justify-between p-3 border-b border-border">
                    <h4 className="font-semibold text-sm">الإشعارات</h4>
                    {totalUnread > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs h-7 text-muted-foreground"
                        onClick={() => {
                          markAllAsRead();
                          markTaskNotificationsRead(taskViewer);
                        }}
                      >
                        <Check className="h-3 w-3 ml-1" /> تحديد الكل كمقروء
                      </Button>
                    )}
                  </div>
                  <ScrollArea className="max-h-80">
                    {taskNotifs.slice(0, 30).map((n) => (
                      <div
                        key={n.id}
                        className={`flex gap-3 p-3 border-b border-border/50 cursor-pointer hover:bg-muted/50 transition-colors ${!n.read ? "bg-muted/30" : ""}`}
                        onClick={() => {
                          markTaskNotificationsRead(taskViewer, [n.id]);
                          navigate(`/hr/tasks?task=${encodeURIComponent(n.taskCode || n.taskId)}`);
                        }}
                      >
                        <div className="w-2 h-2 rounded-full mt-2 shrink-0 bg-primary" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className={`text-sm truncate ${!n.read ? "font-semibold" : ""}`}>{n.title}</p>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>
                          <p className="text-[10px] text-muted-foreground mt-1">{new Date(n.at).toLocaleString("ar-EG")}</p>
                        </div>
                      </div>
                    ))}
                    {notifications.length === 0 && taskNotifs.length === 0 ? (
                      <div className="p-6 text-center text-sm text-muted-foreground">لا توجد إشعارات</div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`flex gap-3 p-3 border-b border-border/50 cursor-pointer hover:bg-muted/50 transition-colors ${!n.read ? "bg-muted/30" : ""}`}
                          onClick={() => markAsRead(n.id)}
                        >
                          <div className={`w-2 h-2 rounded-full mt-2 shrink-0 ${typeColors[n.type] || "bg-info"}`} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className={`text-sm truncate ${!n.read ? "font-semibold" : ""}`}>{n.title}</p>
                              {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-muted-foreground mt-1">{n.time}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </ScrollArea>
                </PopoverContent>
              </Popover>

              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground hover:text-foreground">
                    <User className="h-5 w-5" />
                    <span className="hidden md:inline text-sm">{displayEmail?.split("@")[0] || "مستخدم"}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-2" align="end">
                  <div className="text-sm font-medium px-2 py-1">{displayEmail}</div>
                  <div className="text-xs text-muted-foreground px-2 pb-2">
                    {demoSession?.mode === "admin"
                      ? "مدير"
                      : demoSession?.mode === "hr"
                        ? `موارد بشرية: ${demoSession.hrStaffName ?? ""}`
                        : demoSession?.mode === "employee"
                          ? `موظف: ${demoSession.employeeName ?? ""}`
                          : roles.length > 0
                            ? roles.join(", ")
                            : "مستخدم"}
                  </div>
                  <Button variant="ghost" size="sm" className="w-full justify-start text-destructive" onClick={signOut}>
                    <LogOut className="h-4 w-4 ml-2" /> تسجيل الخروج
                  </Button>
                </PopoverContent>
              </Popover>
            </div>
          </header>
          <main className="min-w-0 flex-1 overflow-auto p-3 sm:p-5 md:p-6">
            <CloudSyncBridge>
              <AppErrorBoundary compact resetKey={pathname} fallbackPath="/hr/attendance">
                {children}
              </AppErrorBoundary>
            </CloudSyncBridge>
          </main>
          <SiteFooter />
          {isManager && !slimMobile && (
            <Suspense fallback={null}>
              <AiFloatingChat />
            </Suspense>
          )}
        </div>
      </div>
    </SidebarProvider>
  );
}
