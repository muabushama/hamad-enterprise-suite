import {
  LayoutDashboard, ShoppingCart, Package, Warehouse, Users, FileText,
  CreditCard, UserCog, Building2, Wrench, HeadphonesIcon, BarChart3,
  MessageSquare, ChevronDown, TrendingUp, TrendingDown, Boxes,
  ClipboardList, DollarSign, UserCheck, Calendar, Calculator, Settings,
  QrCode, Layers, Scale, Shield, History, Receipt, Banknote
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubItem, SidebarHeader, SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const menuGroups = [
  {
    label: "الرئيسية",
    items: [
      { title: "لوحة التحكم", url: "/", icon: LayoutDashboard },
    ],
  },
  {
    label: "المبيعات",
    items: [
      { title: "فواتير البيع", url: "/sales/invoices", icon: FileText },
      { title: "العملاء", url: "/sales/customers", icon: Users },
      { title: "عروض الأسعار", url: "/sales/quotes", icon: TrendingUp },
      { title: "المرتجعات", url: "/sales/returns", icon: TrendingDown },
      { title: "الأقساط", url: "/sales/installments", icon: Receipt },
      { title: "الشيكات", url: "/sales/checks", icon: Banknote },
    ],
  },
  {
    label: "المشتريات والاستيراد",
    items: [
      { title: "فواتير الشراء", url: "/purchases/invoices", icon: ShoppingCart },
      { title: "الموردين", url: "/purchases/suppliers", icon: Package },
      { title: "الشحنات", url: "/purchases/shipments", icon: Boxes },
      { title: "الجمارك والإفراج", url: "/purchases/customs", icon: ClipboardList },
      { title: "الاعتمادات المستندية", url: "/purchases/lcs", icon: CreditCard },
      { title: "التكلفة الاستيرادية", url: "/purchases/landed-cost", icon: Calculator },
      { title: "أسعار العملات", url: "/purchases/currency", icon: DollarSign },
    ],
  },
  {
    label: "المخازن والتجميع",
    items: [
      { title: "المخزون", url: "/warehouse/inventory", icon: Warehouse },
      { title: "إدارة المخازن", url: "/warehouse/management", icon: Boxes },
      { title: "الأرقام التسلسلية", url: "/warehouse/serials", icon: QrCode },
      { title: "قوائم المواد BOM", url: "/warehouse/bom", icon: Layers },
      { title: "أذون الاستلام", url: "/warehouse/receipts", icon: ClipboardList },
      { title: "أذون الصرف", url: "/warehouse/dispatch", icon: FileText },
      { title: "نقل البضاعة", url: "/warehouse/transfer", icon: Boxes },
      { title: "شجرة الأصناف", url: "/warehouse/categories", icon: Package },
      { title: "الجرد", url: "/warehouse/stocktake", icon: ClipboardList },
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
    ],
  },
  {
    label: "الموارد البشرية",
    items: [
      { title: "الموظفين", url: "/hr/employees", icon: UserCog },
      { title: "الحضور والانصراف", url: "/hr/attendance", icon: Calendar },
      { title: "الرواتب", url: "/hr/payroll", icon: DollarSign },
      { title: "الإجازات", url: "/hr/leaves", icon: UserCheck },
    ],
  },
  {
    label: "الصيانة والدعم",
    items: [
      { title: "تذاكر الصيانة", url: "/maintenance/jobcards", icon: Wrench },
      { title: "الصيانة العامة", url: "/maintenance", icon: Settings },
      { title: "خدمة العملاء", url: "/support/tickets", icon: HeadphonesIcon },
    ],
  },
  {
    label: "إدارة أخرى",
    items: [
      { title: "الشؤون القانونية", url: "/legal/cases", icon: Scale },
      { title: "العقارات", url: "/realestate", icon: Building2 },
      { title: "الأصول الثابتة", url: "/assets", icon: Wrench },
      { title: "الرسائل", url: "/messages", icon: MessageSquare },
    ],
  },
  {
    label: "الإدارة والنظام",
    items: [
      { title: "سجل التدقيق", url: "/admin/audit", icon: History },
      { title: "الإعدادات", url: "/admin/settings", icon: Settings },
    ],
  },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();

  return (
    <Sidebar collapsible="icon" side="right">
      <SidebarHeader className="p-4 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-sidebar-primary flex items-center justify-center text-sidebar-primary-foreground font-bold text-lg">
            أ
          </div>
          {!collapsed && (
            <div>
              <h2 className="text-sm font-bold text-sidebar-foreground">أبناء محمد التمنه</h2>
              <p className="text-xs text-sidebar-foreground/60">استيراد وتصدير</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {menuGroups.map((group) => (
          <Collapsible key={group.label} defaultOpen className="group/collapsible">
            <SidebarGroup>
              <CollapsibleTrigger asChild>
                <SidebarGroupLabel className="text-sidebar-foreground hover:text-sidebar-primary cursor-pointer flex items-center justify-between text-xs font-bold border border-sidebar-border rounded-lg px-3 py-2 mb-1 bg-sidebar-accent/30">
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
                          isActive={location.pathname === item.url}
                          tooltip={item.title}
                        >
                          <NavLink to={item.url} end className="hover:bg-sidebar-accent/50" activeClassName="bg-sidebar-accent text-sidebar-primary font-medium">
                            <item.icon className="h-4 w-4" />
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
