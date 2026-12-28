import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { employeePortalMenuGroups, getNavMenuGroups, type NavMenuGroup } from "@/components/AppSidebar";
import { isTemnaMobileApp } from "@/lib/mobileAppShell";
import { PageHeader } from "@/components/PageHeader";

const SECTION_TONES = [
  "from-sky-500 to-blue-600",
  "from-emerald-500 to-teal-600",
  "from-violet-500 to-indigo-600",
  "from-amber-500 to-orange-600",
  "from-rose-500 to-pink-600",
  "from-cyan-500 to-sky-600",
  "from-lime-500 to-green-600",
  "from-fuchsia-500 to-purple-600",
  "from-slate-500 to-slate-700",
  "from-red-500 to-rose-600",
  "from-indigo-500 to-blue-700",
  "from-teal-500 to-emerald-700",
];

function sectionGroups(groups: NavMenuGroup[]): NavMenuGroup[] {
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => it.url !== "/home"),
    }))
    .filter((g) => g.items.length > 0);
}

export default function HomeScreenPage() {
  const navigate = useNavigate();
  const { isEmployeePortal, isHrPortal, isAdmin, permissions, accessScope } = useAuth();
  const groups = useMemo(() => {
    try {
      return sectionGroups(getNavMenuGroups({ isEmployeePortal, isHrPortal, isAdmin, permissions, accessScope }));
    } catch {
      return isEmployeePortal ? employeePortalMenuGroups : [];
    }
  }, [isEmployeePortal, isHrPortal, isAdmin, permissions, accessScope]);
  const [openLabels, setOpenLabels] = useState<string[]>(() =>
    isTemnaMobileApp() ? [] : isEmployeePortal ? groups.map((group) => group.label) : ["رفع شيت المرتبات"],
  );
  const singleSection = groups.length <= 1;

  const toggle = (label: string) => {
    setOpenLabels((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  return (
    <div className="space-y-5 pb-10" dir="rtl">
      <PageHeader
        title="الشاشة الرئيسية"
        subtitle={
          singleSection
            ? "اضغط الزر للدخول على الشاشة"
            : "كروت الأقسام — اضغط الكارت لفتح الأزرار اللي جواه"
        }
      />

      <div className={singleSection ? "grid grid-cols-1 gap-3" : "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4"}>
        {groups.map((group, i) => {
          const Icon = group.items[0]?.icon || LayoutGrid;
          const open = openLabels.includes(group.label);
          return (
            <section
              key={group.label}
              className="flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-sm"
            >
              <button
                type="button"
                onClick={() => toggle(group.label)}
                className={`flex w-full items-center justify-between gap-3 bg-gradient-to-l px-4 py-5 text-start text-white ${
                  SECTION_TONES[i % SECTION_TONES.length]
                }`}
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/20">
                    <Icon className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-lg font-bold leading-tight break-words">{group.label}</span>
                    <span className="text-xs text-white/80">{group.items.length} شاشات</span>
                  </span>
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
              </button>

              {open ? (
                <div className={`grid flex-1 gap-2 p-3 ${singleSection ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
                  {group.items.map((item) => {
                    const ItemIcon = item.icon || LayoutGrid;
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => navigate(item.url)}
                        className="group flex min-h-12 items-center gap-3 rounded-xl border bg-background p-3 text-start shadow-sm transition hover:border-primary hover:bg-primary/5 hover:shadow-md"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                          <ItemIcon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1 whitespace-normal break-words text-sm font-semibold leading-6">
                          {item.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
