import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormCard } from "@/components/FormCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { MapLocationPicker } from "@/components/MapLocationPicker";
import { buildMapsUrl, parseLatLng } from "@/lib/mapsLocation";
import {
  DEFAULT_WORK_LOCATIONS,
  loadWorkLocations,
  saveWorkLocations,
  type WorkLocation,
  type WorkLocationKind,
} from "@/lib/workLocationsStorage";
import { loadActivityBranches, activeActivityBranches } from "@/lib/activityBranchesStorage";
import { warehousesForActivityBranch } from "@/lib/orgScope";
import { DEFAULT_DEPARTMENTS, flattenForSelect, loadDepartments } from "@/lib/departmentsStorage";
import { loadWarehouses } from "@/lib/warehouses";

function newId() {
  return `LOC-${Date.now().toString(36)}`;
}

export default function WorkLocationFormPage() {
  const navigate = useNavigate();
  const isNew = !!useMatch({ path: "/hr/locations/new", end: true });
  const editMatch = useMatch({ path: "/hr/locations/:locationId/edit", end: true });
  const locationId = editMatch?.params.locationId;

  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<WorkLocationKind>("other");
  const [activityBranchId, setActivityBranchId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [warehouseRef, setWarehouseRef] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("200");
  const [singlePunch, setSinglePunch] = useState(false);
  const [notes, setNotes] = useState("");

  const all = useMemo(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS), []);
  const allBranches = useMemo(() => loadActivityBranches(), []);
  const branches = useMemo(() => {
    const active = activeActivityBranches(allBranches);
    const current = allBranches.find((b) => b.id === activityBranchId);
    if (current && !active.some((b) => b.id === current.id)) return [...active, current];
    return active;
  }, [allBranches, activityBranchId]);
  const deptOptions = useMemo(() => flattenForSelect(loadDepartments(DEFAULT_DEPARTMENTS)), []);
  const warehouses = useMemo(
    () => warehousesForActivityBranch(activityBranchId || undefined, allBranches, loadWarehouses()),
    [activityBranchId, allBranches],
  );

  useEffect(() => {
    if (isNew) {
      setName("");
      setKind("other");
      setActivityBranchId("");
      setDepartmentId("");
      setWarehouseId("");
      setWarehouseRef("");
      setAddress("");
      setLat("");
      setLng("");
      setRadiusMeters("200");
      setSinglePunch(false);
      setNotes("");
      setReady(true);
      return;
    }
    const row = all.find((x) => x.id === locationId);
    if (!row) {
      toast.error("الموقع غير موجود");
      navigate("/hr/locations", { replace: true });
      return;
    }
    setName(row.name);
    setKind(row.kind);
    setActivityBranchId(row.activityBranchId || "");
    setDepartmentId(row.departmentId || "");
    setWarehouseId(row.warehouseId || "");
    setWarehouseRef(row.warehouseRef || "");
    setAddress(row.address || "");
    setLat(row.lat || "");
    setLng(row.lng || "");
    setRadiusMeters(String(row.radiusMeters ?? 200));
    setSinglePunch(!!row.singlePunch);
    setNotes(row.notes || "");
    setReady(true);
  }, [all, isNew, locationId, navigate]);

  const save = () => {
    if (!name.trim()) {
      toast.error("اسم الموقع مطلوب");
      return;
    }
    if (!activityBranchId) {
      toast.error("حدد فرع النشاط ليسكن مكان العمل تحته");
      return;
    }
    const radius = Math.min(400, Math.max(200, Number(radiusMeters) || 200));
    const rows = loadWorkLocations(DEFAULT_WORK_LOCATIONS);
    const pickedWh = warehouses.find((w) => w.id === warehouseId);
    const payload: WorkLocation = {
      id: isNew ? newId() : (locationId as string),
      name: name.trim(),
      kind,
      activityBranchId,
      departmentId: departmentId || undefined,
      warehouseId: warehouseId || undefined,
      warehouseRef: warehouseRef.trim() || pickedWh?.code || undefined,
      address: address.trim() || undefined,
      lat: lat.trim() || undefined,
      lng: lng.trim() || undefined,
      radiusMeters: radius,
      singlePunch,
      notes: notes.trim() || undefined,
    };
    const next = isNew
      ? [payload, ...rows]
      : rows.map((x) => (x.id === locationId ? payload : x));
    saveWorkLocations(next);
    toast.success(isNew ? "تمت إضافة الموقع" : "تم حفظ التعديلات");
    navigate("/hr/locations");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/locations">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للمواقع
        </Link>
      </Button>

      <h1 className="text-2xl font-bold">{isNew ? "إضافة موقع جديد" : "تعديل موقع"}</h1>

      <FormCard title="بيانات الموقع">
          <div>
            <Label>الاسم</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>النوع</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as WorkLocationKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="warehouse">مخزن</SelectItem>
                <SelectItem value="shop">محل</SelectItem>
                <SelectItem value="office">مكتب</SelectItem>
                <SelectItem value="other">أخرى</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>فرع النشاط *</Label>
            <Select value={activityBranchId || "none"} onValueChange={(v) => {
              const next = v === "none" ? "" : v;
              setActivityBranchId(next);
              setWarehouseId("");
            }}>
              <SelectTrigger><SelectValue placeholder="اختر الفرع" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— اختر فرع النشاط —</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.code} — {b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">
              يسكن المكتب أو المخزن تحت فرع النشاط. أضف الفروع من{" "}
              <Link className="text-primary underline" to="/warehouse/branches">فروع النشاط</Link>
              ، والمخازن من{" "}
              <Link className="text-primary underline" to="/warehouse/management">إدارة المخازن</Link>.
            </p>
          </div>
          <div>
            <Label>القسم المسؤول</Label>
            <Select value={departmentId || "none"} onValueChange={(v) => setDepartmentId(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="اختياري" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {deptOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>المخزن التابع (من شاشة المخازن)</Label>
            <Select value={warehouseId || "none"} onValueChange={(v) => setWarehouseId(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="لمخزن / استلام" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— بدون مخزن (مكتب/محل) —</SelectItem>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>{w.code} — {w.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>مرجع المخزن (اختياري)</Label>
            <Input
              placeholder="مثال: MK126"
              value={warehouseRef}
              onChange={(e) => setWarehouseRef(e.target.value)}
            />
          </div>
          <div>
            <Label>العنوان</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="العنوان التفصيلي" />
          </div>
      </FormCard>

      <FormCard title="إعدادات البصمة والموقع الجغرافي">
          <MapLocationPicker
            value={lat && lng ? buildMapsUrl(Number(lat), Number(lng)) : ""}
            onChange={(url) => {
              const p = parseLatLng(url);
              if (p) {
                setLat(String(p.lat));
                setLng(String(p.lng));
              }
            }}
            label="موقع الحضور على الخريطة"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>خط العرض (Lat)</Label>
              <Input dir="ltr" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="يُملأ من الخريطة أو موقعي الحالي" />
            </div>
            <div>
              <Label>خط الطول (Lng)</Label>
              <Input dir="ltr" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="يُملأ تلقائياً" />
            </div>
          </div>
          <div>
            <Label>نطاق البصم والمغادرة التلقائية بالمتر (من 200 إلى 400)</Label>
            <Input type="number" min={200} max={400} value={radiusMeters} onChange={(e) => setRadiusMeters(e.target.value)} />
            <p className="text-xs text-muted-foreground mt-1">GPS الموبايل بيتأخر؛ الافتراضي 200م عشان البصمة تتم من موقع العمل.</p>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label>البصمة مرة واحدة فقط</Label>
              <p className="text-xs text-muted-foreground">يُسمح للعامل بالبصم مرة واحدة في هذا المكان</p>
            </div>
            <Switch checked={singlePunch} onCheckedChange={setSinglePunch} />
          </div>
          <div>
            <Label>ملاحظة</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
      </FormCard>

      <div className="flex gap-2">
        <Button onClick={save}>حفظ</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/locations">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
