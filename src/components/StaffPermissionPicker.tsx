import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { DEFAULT_DEPARTMENTS, loadDepartments } from "@/lib/departmentsStorage";
import { flattenDepartments } from "@/lib/accessScope";
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  allPagesOfGrantedModules,
  defaultHrPermissions,
  emptyPermissions,
  pagesForPermission,
  type AccessScope,
  type PermissionKey,
  type PermissionMap,
} from "@/lib/permissions";
import { loadWarehouses } from "@/lib/warehouses";
import { loadWorkLocations } from "@/lib/workLocationsStorage";

function toggleId(list: string[] | undefined, id: string, on: boolean): string[] {
  const cur = list || [];
  if (on) return cur.includes(id) ? cur : [...cur, id];
  return cur.filter((x) => x !== id);
}

export function StaffPermissionPicker({
  value,
  scope,
  onChange,
}: {
  value: PermissionMap;
  scope: AccessScope;
  onChange: (next: PermissionMap, scope: AccessScope) => void;
}) {
  const warehouses = useMemo(() => loadWarehouses().filter((w) => w.isActive !== false), []);
  const branches = useMemo(() => loadActivityBranches().filter((b) => b.isActive !== false), []);
  const locations = useMemo(() => loadWorkLocations(), []);
  const departments = useMemo(() => flattenDepartments(loadDepartments(DEFAULT_DEPARTMENTS)), []);

  const emit = (perms: PermissionMap, nextScope: AccessScope) => onChange(perms, nextScope);

  const setGroup = (keys: PermissionKey[], checked: boolean) => {
    const next = { ...value };
    for (const key of keys) next[key] = checked;
    let pages = scope.pages;
    if (pages?.length) {
      const groupUrls = keys.flatMap((k) => pagesForPermission(k).map((p) => p.url));
      pages = checked
        ? Array.from(new Set([...pages, ...groupUrls]))
        : pages.filter((url) => !groupUrls.includes(url));
      if (!pages.length || pages.length === allPagesOfGrantedModules(next).length) pages = undefined;
    }
    emit(next, { ...scope, pages });
  };

  const toggleModule = (key: PermissionKey, checked: boolean) => {
    const next = { ...value, [key]: checked };
    const urls = pagesForPermission(key).map((p) => p.url);
    let pages = scope.pages;
    if (pages?.length) {
      pages = checked
        ? Array.from(new Set([...pages, ...urls]))
        : pages.filter((url) => !urls.includes(url));
      if (!pages.length || pages.length === allPagesOfGrantedModules(next).length) pages = undefined;
    }
    const nextScope = { ...scope, pages };
    if (!checked && key === "manageWarehouses") delete nextScope.warehouseIds;
    emit(next, nextScope);
  };

  const togglePage = (key: PermissionKey, url: string, checked: boolean) => {
    const current = scope.pages?.length ? [...scope.pages] : allPagesOfGrantedModules(value);
    const pages = checked ? Array.from(new Set([...current, url])) : current.filter((x) => x !== url);
    const modulePages = pagesForPermission(key);
    const anyOn = modulePages.some((p) => pages.includes(p.url));
    const nextPerms = { ...value, [key]: anyOn };
    const allGranted = allPagesOfGrantedModules(nextPerms);
    emit(nextPerms, {
      ...scope,
      pages: pages.length && pages.length !== allGranted.length ? pages : undefined,
    });
  };

  const setAllEntities = (field: keyof Pick<AccessScope, "warehouseIds" | "branchIds" | "locationIds" | "departmentIds">, all: boolean) => {
    const next = { ...scope };
    if (all) delete next[field];
    else next[field] = [];
    emit(value, next);
  };

  return (
    <div className="space-y-4 max-h-[58vh] overflow-y-auto pe-1">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => emit(emptyPermissions(true), {})}>
          تحديد الكل
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => emit(emptyPermissions(false), {})}>
          إلغاء الكل
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => emit(defaultHrPermissions(), {})}>
          صلاحيات HR الافتراضية
        </Button>
      </div>
      {PERMISSION_GROUPS.map((group) => {
        const allOn = group.keys.every((k) => value[k]);
        return (
          <div key={group.title} className="rounded-lg border p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{group.title}</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setGroup(group.keys, !allOn)}>
                {allOn ? "إلغاء المجموعة" : "تحديد المجموعة"}
              </Button>
            </div>
            <div className="space-y-3">
              {group.keys.map((key) => {
                const pages = pagesForPermission(key);
                const showPages = pages.length > 1 && value[key];
                return (
                  <div key={key} className="rounded-md border border-border/60 bg-sky-50/40 p-2.5 dark:bg-sky-950/20">
                    <label className="flex items-center gap-2 text-sm cursor-pointer font-medium">
                      <Checkbox checked={value[key] === true} onCheckedChange={(c) => toggleModule(key, c === true)} />
                      <span>{PERMISSION_LABELS[key]}</span>
                    </label>
                    {showPages && (
                      <div className="mt-2 ms-6 grid gap-1.5 sm:grid-cols-2">
                        {pages.map((page) => (
                          <label key={page.url} className="flex items-center gap-2 text-xs cursor-pointer text-muted-foreground">
                            <Checkbox
                              checked={!scope.pages?.length || scope.pages.includes(page.url)}
                              onCheckedChange={(c) => togglePage(key, page.url, c === true)}
                            />
                            <span>{page.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {value.manageWarehouses && warehouses.length > 0 && (
        <EntityPicker
          title="مخازن معيّنة"
          hint="لو سيبت «كل المخازن» هيشوف كل المخازن. لو لغيتها اختار المخازن المسموح بيها فقط."
          allLabel="كل المخازن"
          allOn={!Array.isArray(scope.warehouseIds)}
          onAll={(all) => setAllEntities("warehouseIds", all)}
          items={warehouses.map((w) => ({ id: w.id, label: `${w.name}${w.code ? ` — ${w.code}` : ""}` }))}
          selected={scope.warehouseIds || []}
          onToggle={(id, on) => emit(value, { ...scope, warehouseIds: toggleId(scope.warehouseIds || [], id, on) })}
        />
      )}

      {(value.manageWarehouses || value.manageSales || value.managePurchases || value.manageFinance) && branches.length > 0 && (
        <EntityPicker
          title="فروع معيّنة"
          hint="تقييد فروع النشاط اللي الحساب يشتغل عليها."
          allLabel="كل الفروع"
          allOn={!Array.isArray(scope.branchIds)}
          onAll={(all) => setAllEntities("branchIds", all)}
          items={branches.map((b) => ({ id: b.id, label: b.name }))}
          selected={scope.branchIds || []}
          onToggle={(id, on) => emit(value, { ...scope, branchIds: toggleId(scope.branchIds || [], id, on) })}
        />
      )}

      {value.manageLocations && locations.length > 0 && (
        <EntityPicker
          title="أماكن عمل معيّنة"
          hint="تقييد أماكن العمل الظاهرة للحساب."
          allLabel="كل أماكن العمل"
          allOn={!Array.isArray(scope.locationIds)}
          onAll={(all) => setAllEntities("locationIds", all)}
          items={locations.map((l) => ({ id: l.id, label: l.name }))}
          selected={scope.locationIds || []}
          onToggle={(id, on) => emit(value, { ...scope, locationIds: toggleId(scope.locationIds || [], id, on) })}
        />
      )}

      {(value.manageDepartments || value.manageEmployees) && departments.length > 0 && (
        <EntityPicker
          title="أقسام هيكلية معيّنة"
          hint="تقييد هيكل الأقسام والموظفين التابعين لها."
          allLabel="كل الأقسام"
          allOn={!Array.isArray(scope.departmentIds)}
          onAll={(all) => setAllEntities("departmentIds", all)}
          items={departments.map((d) => ({ id: d.id, label: `${" ".repeat(d.depth * 2)}${d.name}` }))}
          selected={scope.departmentIds || []}
          onToggle={(id, on) => emit(value, { ...scope, departmentIds: toggleId(scope.departmentIds || [], id, on) })}
        />
      )}
    </div>
  );
}

function EntityPicker({
  title,
  hint,
  allLabel,
  allOn,
  onAll,
  items,
  selected,
  onToggle,
}: {
  title: string;
  hint: string;
  allLabel: string;
  allOn: boolean;
  onAll: (all: boolean) => void;
  items: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string, on: boolean) => void;
}) {
  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{title}</p>
        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <Checkbox checked={allOn} onCheckedChange={(c) => onAll(c === true)} />
          {allLabel}
        </label>
      </div>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
      {!allOn && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {items.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox checked={selected.includes(item.id)} onCheckedChange={(c) => onToggle(item.id, c === true)} />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
