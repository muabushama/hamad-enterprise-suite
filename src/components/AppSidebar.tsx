import {
  LayoutDashboard, ShoppingCart, Package, Warehouse, Users, FileText,
  CreditCard, UserCog, Building2, Wrench, BarChart3,
  MessageSquare, ChevronDown, TrendingUp, TrendingDown, Boxes,
  ClipboardList, ClipboardCheck, DollarSign, UserCheck, Calendar, Calculator, Settings, LayoutList, MapPinned, MapPin,
  QrCode, Layers, Scale, Shield, History, Receipt, Banknote, Mic, Plus, Globe, Tags, Network, Clock, Home,
  Percent,
  Container, Sparkles, Hand, Camera, Bot, Cpu, Gauge, FileSpreadsheet, Wallet, Sheet
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavMenuItem = { title: string; url: string; icon: LucideIcon };
export type NavMenuGroup = { label: string; items: NavMenuItem[] };
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { filterMenuByPermissions, type AccessScope, type PermissionMap } from "@/lib/permissions";
import { isTemnaMobileApp } from "@/lib/mobileAppShell";
import { APP_LOGO_SRC } from "@/lib/branding";
import { NAV_GROUP_TONE } from "@/lib/uiPalette";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubItem, SidebarHeader, SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export const menuGroups: NavMenuGroup[] = [
  {
    label: "الرئيسية",
    items: [
      { title: "الشاشة الرئيسية", url: "/home", icon: Home },
      { title: "لوحة التحكم", url: "/", icon: LayoutDashboard },
    ],
  },
  {
    label: "المبيعات",
    items: [
      { title: "فواتير البيع", url: "/sales/invoices", icon: FileText },
      { title: "نقطة البيع POS", url: "/sales/pos", icon: ShoppingCart },
      { title: "فواتير نقطة البيع", url: "/sales/pos/invoices", icon: Receipt },
      { title: "خصم طلبات نقطة بيع POS", url: "/sales/pos/discounts", icon: Percent },
      { title: "عملاء نقاط البيع", url: "/sales/pos/customers", icon: Users },
      { title: "المبيعات المنتظرة", url: "/sales/pending", icon: Receipt },
      { title: "عروض الأسعار", url: "/sales/quotes", icon: TrendingUp },
      { title: "المرتجعات", url: "/sales/returns", icon: TrendingDown },
      { title: "الأقساط", url: "/sales/installments", icon: Receipt },
      { title: "الشيكات", url: "/sales/checks", icon: Banknote },
      { title: "الكمبيالات", url: "/sales/promissory-notes", icon: FileText },
      { title: "دفعات مالية", url: "/finance/payment-plans", icon: CreditCard },
    ],
  },
  {
    label: "عملاء و موردين",
    items: [
      { title: "العملاء", url: "/parties/customers", icon: Users },
      { title: "الموردين", url: "/parties/suppliers", icon: Package },
      { title: "عميل مورد", url: "/parties/customer-suppliers", icon: UserCheck },
      { title: "مجموعات الموردين", url: "/parties/supplier-groups", icon: Tags },
      { title: "بضاعة أول المدة", url: "/parties/opening-stock", icon: Boxes },
    ],
  },
  {
    label: "المنتجات",
    items: [
      { title: "جميع المنتجات", url: "/products/all", icon: LayoutList },
      { title: "إضافة منتج", url: "/products/new", icon: Plus },
      { title: "الوحدات", url: "/products/units", icon: Scale },
      { title: "العلامات التجارية", url: "/products/brands", icon: Tags },
      { title: "بلد المنشأ", url: "/products/origins", icon: Globe },
      { title: "التصنيفات", url: "/products/categories", icon: Package },
      { title: "المجموعات البيعية", url: "/products/sales-groups", icon: Tags },
      { title: "كارت المنتج", url: "/products/card", icon: ClipboardList },
    ],
  },
  {
    label: "المشتريات والاستيراد",
    items: [
      { title: "فاتورة شراء مصرية", url: "/purchases/invoices/local", icon: ShoppingCart },
      { title: "فاتورة شراء استيرادية", url: "/purchases/invoices/import", icon: Globe },
      { title: "الشحنات", url: "/purchases/shipments", icon: Boxes },
      { title: "الجمارك والإفراج", url: "/purchases/customs", icon: ClipboardList },
      { title: "الاعتمادات المستندية", url: "/purchases/lcs", icon: CreditCard },
      { title: "التكلفة الاستيرادية", url: "/purchases/landed-cost", icon: Calculator },
      { title: "أسعار العملات", url: "/purchases/currency", icon: DollarSign },
    ],
  },
  {
    label: "تحسين تحميل الحاويات",
    items: [
      { title: "لوحة التحميل", url: "/containers", icon: LayoutDashboard },
      { title: "الشحنات", url: "/containers/shipments", icon: Boxes },
      { title: "تحسين تحميل جديد", url: "/containers/new", icon: Plus },
      { title: "الحاويات", url: "/containers/types", icon: Container },
      { title: "التحميل اليدوي", url: "/containers/manual", icon: Hand },
      { title: "التحميل بالذكاء الاصطناعي", url: "/containers/ai", icon: Sparkles },
      { title: "نتائج التحسين", url: "/containers/results", icon: BarChart3 },
      { title: "المنتجات المرشحة", url: "/containers/candidates", icon: Package },
      { title: "Computer Vision", url: "/containers/vision", icon: Camera },
      { title: "تقارير التحميل", url: "/containers/reports", icon: FileText },
    ],
  },
  {
    label: "الذكاء الاصطناعي",
    items: [
      { title: "شات AI السيستم", url: "/ai/assistant", icon: Bot },
      { title: "التحليلات والتوقعات", url: "/ai/insights", icon: Cpu },
    ],
  },
  {
    label: "المخازن",
    items: [
      { title: "المخزون", url: "/warehouse/inventory", icon: Warehouse },
      { title: "إدارة المخازن", url: "/warehouse/management", icon: Boxes },
      { title: "شجرة المنتجات", url: "/warehouse/product-tree", icon: Package },
      { title: "تسكين المنتجات", url: "/warehouse/placement", icon: MapPinned },
      { title: "الأرقام التسلسلية", url: "/warehouse/serials", icon: QrCode },
      { title: "إذن فاتورة", url: "/warehouse/receipts", icon: ClipboardList },
      { title: "إذن استلام", url: "/warehouse/goods-receipts", icon: ClipboardCheck },
      { title: "أذون الصرف", url: "/warehouse/dispatch", icon: FileText },
      { title: "إذن نقل (صرف/استلام)", url: "/warehouse/transfer", icon: Boxes },
      { title: "كارت المنتج (حركة مخزون)", url: "/warehouse/item-card", icon: ClipboardList },
      { title: "فروع النشاط", url: "/warehouse/branches", icon: MapPin },
      { title: "إعداد المخزن للذكاء الاصطناعي", url: "/warehouse/slotting-setup", icon: Sparkles },
    ],
  },
  {
    label: "الجرد",
    items: [
      { title: "عمليات الجرد", url: "/stocktake", icon: ClipboardList },
    ],
  },
  {
    label: "الحسابات والخزينة",
    items: [
      { title: "الخزينة", url: "/finance/treasury", icon: DollarSign },
      { title: "شجرة الحسابات", url: "/finance/accounts", icon: Calculator },
      { title: "المصروفات", url: "/finance/expenses", icon: CreditCard },
      { title: "القيود المحاسبية", url: "/finance/journal", icon: ClipboardList },
      { title: "خريطة الحسابات", url: "/finance/treemap", icon: BarChart3 },
      { title: "التقارير المالية", url: "/finance/reports", icon: BarChart3 },
      { title: "تقارير المشتريات والمبيعات", url: "/finance/commercial-reports", icon: TrendingUp },
    ],
  },
  {
    label: "الموارد البشرية",
    items: [
      { title: "الموظفين", url: "/hr/employees", icon: UserCog },
      { title: "الشفتات", url: "/hr/employees/shifts", icon: Clock },
      { title: "الحضور والانصراف", url: "/hr/attendance", icon: Calendar },
      { title: "الإجازات", url: "/hr/leaves", icon: UserCheck },
      { title: "أنواع الإجازات/التأخير", url: "/hr/leave-policy", icon: ClipboardList },
      { title: "السياسات والعطل", url: "/hr/employees/holidays", icon: Calendar },
      { title: "رفع شيت المرتبات", url: "/hr/payroll-2", icon: FileSpreadsheet },
      { title: "المديونيات والسلف", url: "/hr/debts", icon: Wallet },
      { title: "المهام", url: "/hr/tasks", icon: ClipboardList },
      { title: "مؤشر الأداء KPIs", url: "/hr/kpis", icon: Gauge },
    ],
  },
  {
    label: "الأقسام والهياكل",
    items: [
      { title: "هيكل الأقسام", url: "/hr/employees/departments", icon: Network },
      { title: "أنواع المهام وتصنيفها", url: "/hr/task-categories", icon: Tags },
      { title: "أماكن العمل", url: "/hr/locations", icon: MapPinned },
      { title: "فروع النشاط", url: "/warehouse/branches", icon: MapPin },
      { title: "إدارة المخازن", url: "/warehouse/management", icon: Boxes },
    ],
  },
  {
    label: "رفع شيت المرتبات",
    items: [
      { title: "رفع شيت Excel", url: "/hr/payroll-2", icon: FileSpreadsheet },
      { title: "ربط Google Sheet", url: "/hr/google-sheets", icon: Sheet },
    ],
  },
  {
    label: "الصيانة والدعم",
    items: [
      { title: "تذاكر الصيانة", url: "/maintenance/jobcards", icon: Wrench },
      { title: "الشكاوى", url: "/support/tickets", icon: MessageSquare },
      { title: "المقترحات", url: "/support/suggestions", icon: FileText },
      { title: "الصيانة العامة", url: "/maintenance", icon: Settings },
    ],
  },
  {
    label: "إدارة أخرى",
    items: [
      { title: "الشؤون القانونية", url: "/legal/cases", icon: Scale },
      { title: "العقود", url: "/legal/contracts", icon: FileText },
      { title: "العقارات", url: "/realestate", icon: Building2 },
      { title: "الأصول الثابتة", url: "/assets", icon: Wrench },
      { title: "الرسائل", url: "/messages", icon: MessageSquare },
    ],
  },
  {
    label: "الأدوات",
    items: [
      { title: "البحث الصوتي", url: "/tools/voice-search", icon: Mic },
    ],
  },
  {
    label: "الإدارة والنظام",
    items: [
      { title: "حسابات وصلاحيات الموظفين", url: "/admin/accounts", icon: UserCog },
      { title: "سجل التدقيق", url: "/admin/audit", icon: History },
      { title: "الإعدادات", url: "/admin/settings", icon: Settings },
    ],
  },
];

export const employeePortalMenuGroups: NavMenuGroup[] = [
  {
    label: "حسابي",
    items: [
      { title: "الشاشة الرئيسية", url: "/home", icon: Home },
      { title: "الحضور والانصراف", url: "/hr/attendance", icon: Calendar },
      { title: "الإجازات", url: "/hr/leaves", icon: UserCheck },
      { title: "راتبي", url: "/hr/payroll", icon: DollarSign },
      { title: "مهامي", url: "/hr/tasks", icon: ClipboardList },
      { title: "مؤشر أدائي", url: "/hr/kpis", icon: Gauge },
      { title: "الرسائل", url: "/messages", icon: MessageSquare },
      { title: "البحث الصوتي", url: "/tools/voice-search", icon: Mic },
    ],
  },
];

/** واجهة موظفي HR: كل شاشات الموارد البشرية + الرسائل */
export const hrPortalMenuGroups: NavMenuGroup[] = [
  {
    label: "الرئيسية",
    items: [
      { title: "الشاشة الرئيسية", url: "/home", icon: Home },
      { title: "لوحة التحكم", url: "/", icon: LayoutDashboard },
    ],
  },
  {
    label: "الموارد البشرية",
    items: [
      { title: "الموظفين", url: "/hr/employees", icon: UserCog },
      { title: "الشفتات", url: "/hr/employees/shifts", icon: Clock },
      { title: "الحضور والانصراف", url: "/hr/attendance", icon: Calendar },
      { title: "الإجازات", url: "/hr/leaves", icon: UserCheck },
      { title: "أنواع الإجازات/التأخير", url: "/hr/leave-policy", icon: ClipboardList },
      { title: "السياسات والعطل", url: "/hr/employees/holidays", icon: Calendar },
      { title: "رفع شيت المرتبات", url: "/hr/payroll-2", icon: FileSpreadsheet },
      { title: "المديونيات والسلف", url: "/hr/debts", icon: Wallet },
      { title: "المهام", url: "/hr/tasks", icon: ClipboardList },
      { title: "مؤشر الأداء KPIs", url: "/hr/kpis", icon: Gauge },
    ],
  },
  {
    label: "الأقسام والهياكل",
    items: [
      { title: "هيكل الأقسام", url: "/hr/employees/departments", icon: Network },
      { title: "أنواع المهام وتصنيفها", url: "/hr/task-categories", icon: Tags },
      { title: "أماكن العمل", url: "/hr/locations", icon: MapPinned },
      { title: "فروع النشاط", url: "/warehouse/branches", icon: MapPin },
      { title: "إدارة المخازن", url: "/warehouse/management", icon: Boxes },
    ],
  },
  {
    label: "رفع شيت المرتبات",
    items: [
      { title: "رفع شيت Excel", url: "/hr/payroll-2", icon: FileSpreadsheet },
      { title: "ربط Google Sheet", url: "/hr/google-sheets", icon: Sheet },
    ],
  },
  {
    label: "عام",
    items: [
      { title: "الرسائل", url: "/messages", icon: MessageSquare },
      { title: "البحث الصوتي", url: "/tools/voice-search", icon: Mic },
    ],
  },
];

export const mobileShellMenuGroups: NavMenuGroup[] = [
  {
    label: "الرئيسية",
    items: [{ title: "الشاشة الرئيسية", url: "/home", icon: Home }],
  },
  {
    label: "الموارد البشرية",
    items: [
      { title: "الحضور والانصراف", url: "/hr/attendance", icon: Calendar },
      { title: "المهام", url: "/hr/tasks", icon: ClipboardList },
      { title: "الموظفين", url: "/hr/employees", icon: UserCog },
      { title: "الإجازات", url: "/hr/leaves", icon: UserCheck },
      { title: "أماكن العمل", url: "/hr/locations", icon: MapPinned },
    ],
  },
  {
    label: "المبيعات والمشتريات",
    items: [
      { title: "فواتير البيع", url: "/sales/invoices", icon: FileText },
      { title: "فاتورة شراء مصرية", url: "/purchases/invoices/local", icon: ShoppingCart },
      { title: "فاتورة شراء استيرادية", url: "/purchases/invoices/import", icon: Globe },
    ],
  },
  {
    label: "المنتجات",
    items: [
      { title: "جميع المنتجات", url: "/products/all", icon: LayoutList },
      { title: "إضافة منتج", url: "/products/new", icon: Plus },
      { title: "التصنيفات", url: "/products/categories", icon: Package },
    ],
  },
  {
    label: "المخازن",
    items: [
      { title: "المخزون", url: "/warehouse/inventory", icon: Warehouse },
      { title: "إدارة المخازن", url: "/warehouse/management", icon: Boxes },
      { title: "شجرة المنتجات", url: "/warehouse/product-tree", icon: Package },
      { title: "تسكين المنتجات", url: "/warehouse/placement", icon: MapPinned },
      { title: "الأرقام التسلسلية", url: "/warehouse/serials", icon: QrCode },
      { title: "إذن فاتورة", url: "/warehouse/receipts", icon: ClipboardList },
      { title: "إذن استلام", url: "/warehouse/goods-receipts", icon: ClipboardCheck },
      { title: "أذون الصرف", url: "/warehouse/dispatch", icon: FileText },
      { title: "إذن نقل (صرف/استلام)", url: "/warehouse/transfer", icon: Boxes },
      { title: "كارت المنتج (حركة مخزون)", url: "/warehouse/item-card", icon: ClipboardList },
      { title: "فروع النشاط", url: "/warehouse/branches", icon: MapPin },
      { title: "إعداد المخزن للذكاء الاصطناعي", url: "/warehouse/slotting-setup", icon: Sparkles },
      { title: "عمليات الجرد", url: "/stocktake", icon: ClipboardList },
    ],
  },
];

export function getNavMenuGroups(opts: {
  isEmployeePortal?: boolean;
  isHrPortal?: boolean;
  isAdmin?: boolean;
  permissions?: PermissionMap;
  accessScope?: AccessScope;
}): NavMenuGroup[] {
  if (opts.isEmployeePortal) return employeePortalMenuGroups;
  if (isTemnaMobileApp()) return mobileShellMenuGroups;
  if (opts.isAdmin) return menuGroups;
  if (opts.isHrPortal && opts.permissions) {
    return filterMenuByPermissions(menuGroups, opts.permissions, opts.accessScope);
  }
  if (opts.isHrPortal) return hrPortalMenuGroups;
  return menuGroups;
}

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const { isEmployeePortal, isHrPortal, isAdmin, permissions, accessScope } = useAuth();
  const groups = (() => {
    try {
      return getNavMenuGroups({ isEmployeePortal, isHrPortal, isAdmin, permissions, accessScope });
    } catch {
      return isEmployeePortal ? employeePortalMenuGroups : [];
    }
  })();

  return (
    <Sidebar collapsible="icon" side="right">
      <SidebarHeader className="p-4 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <img
            src={APP_LOGO_SRC}
            alt="شعار النظام"
            className="h-11 w-11 object-contain"
          />
          {!collapsed && (
            <div>
              <h2 className="text-sm font-bold text-sidebar-foreground">أبناء محمد التمنه</h2>
              <p className="text-xs text-sidebar-foreground/60">استيراد وتصدير</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {groups.map((group) => (
          <Collapsible key={group.label} defaultOpen={group.label === "رفع شيت المرتبات"} className="group/collapsible">
            <SidebarGroup>
              <CollapsibleTrigger asChild>
                <SidebarGroupLabel className={`mb-1 flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold ${NAV_GROUP_TONE[group.label] || "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground"}`}>
                  {!collapsed && group.label}
                  {!collapsed && <ChevronDown className="h-3 w-3 transition-transform group-data-[state=open]/collapsible:rotate-180" />}
                </SidebarGroupLabel>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          asChild
                          isActive={
                            location.pathname === item.url ||
                            location.pathname.startsWith(`${item.url}/`)
                          }
                          tooltip={item.title}
                        >
                          <NavLink
                            to={item.url}
                            end={item.url !== "/purchases/invoices/local" && item.url !== "/purchases/invoices/import"}
                            className="hover:bg-sidebar-accent/50"
                            activeClassName="bg-sidebar-accent text-sidebar-primary font-semibold"
                          >
                            {item.icon ? <item.icon className="h-4 w-4" /> : null}
                            {!collapsed && <span>{item.title}</span>}
                          </NavLink>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-3 border-t border-sidebar-border">
        {!collapsed && (
          <div className="text-xs text-sidebar-foreground/40 text-center">
            نظام إدارة متكامل v2.0
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
