import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Warehouse as WarehouseIcon, Plus, Edit, Trash2, ChevronDown, ChevronLeft,
  MapPin, Box, Layers, Grid3X3, Eye
, Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { initialWarehouses, type Warehouse, type WarehouseRoom, type WarehouseBay, type WarehouseSlot } from "@/lib/warehouses";

export default function WarehouseManagementPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>(initialWarehouses);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["WH-001"]));
  const [expandedRooms, setExpandedRooms] = useState<Set<string>>(new Set());
  const [expandedBays, setExpandedBays] = useState<Set<string>>(new Set());

  // Dialogs
  const [whDialog, setWhDialog] = useState(false);
  const [roomDialog, setRoomDialog] = useState(false);
  const [bayDialog, setBayDialog] = useState(false);
  const [slotDialog, setSlotDialog] = useState(false);
  const [editWh, setEditWh] = useState<Warehouse | null>(null);
  const [parentWhId, setParentWhId] = useState("");
  const [parentRoomId, setParentRoomId] = useState("");
  const [parentBayId, setParentBayId] = useState("");

  const [whForm, setWhForm] = useState({ name: "", location: "", type: "عادي" as Warehouse["type"], capacity: "", notes: "" });
  const [roomForm, setRoomForm] = useState({ name: "" });
  const [bayForm, setBayForm] = useState({ name: "" });
  const [slotForm, setSlotForm] = useState({ name: "", type: "letter" as "number" | "letter" });

  const [viewWh, setViewWh] = useState<Warehouse | null>(null);

  const toggle = (set: Set<string>, id: string, setter: (s: Set<string>) => void) => {
    const next = new Set(set);
    next.has(id) ? next.delete(id) : next.add(id);
    setter(next);
  };

  const totalCapacity = warehouses.reduce((s, w) => s + w.capacity, 0);
  const totalUsed = warehouses.reduce((s, w) => s + w.used, 0);
  const totalRooms = warehouses.reduce((s, w) => s + w.rooms.length, 0);
  const totalBays = warehouses.reduce((s, w) => s + w.rooms.reduce((s2, r) => s2 + r.bays.length, 0), 0);

  const genId = (prefix: string) => `${prefix}-${String(Date.now()).slice(-6)}`;

  // Warehouse CRUD
  const openAddWh = () => { setEditWh(null); setWhForm({ name: "", location: "", type: "عادي", capacity: "", notes: "" }); setWhDialog(true); };
  const openEditWh = (wh: Warehouse) => { setEditWh(wh); setWhForm({ name: wh.name, location: wh.location, type: wh.type, capacity: String(wh.capacity), notes: wh.notes }); setWhDialog(true); };
  const saveWh = () => {
    if (!whForm.name) { toast.error("أدخل اسم المخزن"); return; }
    if (editWh) {
      setWarehouses(warehouses.map(w => w.id === editWh.id ? { ...w, name: whForm.name, location: whForm.location, type: whForm.type, capacity: Number(whForm.capacity) || 0, notes: whForm.notes } : w));
      toast.success("تم تعديل المخزن");
    } else {
      setWarehouses([...warehouses, { id: genId("WH"), name: whForm.name, location: whForm.location, type: whForm.type, capacity: Number(whForm.capacity) || 0, used: 0, rooms: [], isActive: true, notes: whForm.notes }]);
      toast.success("تم إضافة المخزن");
    }
    setWhDialog(false);
  };
  const deleteWh = (id: string) => { setWarehouses(warehouses.filter(w => w.id !== id)); toast.success("تم حذف المخزن"); };

  // Room CRUD
  const openAddRoom = (whId: string) => { setParentWhId(whId); setRoomForm({ name: "" }); setRoomDialog(true); };
  const saveRoom = () => {
    if (!roomForm.name) { toast.error("أدخل اسم الغرفة"); return; }
    setWarehouses(warehouses.map(w => w.id === parentWhId ? { ...w, rooms: [...w.rooms, { id: genId("R"), name: roomForm.name, bays: [] }] } : w));
    setRoomDialog(false);
    toast.success("تم إضافة الغرفة");
  };
  const deleteRoom = (whId: string, roomId: string) => {
    setWarehouses(warehouses.map(w => w.id === whId ? { ...w, rooms: w.rooms.filter(r => r.id !== roomId) } : w));
    toast.success("تم حذف الغرفة");
  };

  // Bay CRUD
  const openAddBay = (whId: string, roomId: string) => { setParentWhId(whId); setParentRoomId(roomId); setBayForm({ name: "" }); setBayDialog(true); };
  const saveBay = () => {
    if (!bayForm.name) { toast.error("أدخل اسم الباكية"); return; }
    setWarehouses(warehouses.map(w => w.id === parentWhId ? {
      ...w, rooms: w.rooms.map(r => r.id === parentRoomId ? { ...r, bays: [...r.bays, { id: genId("B"), name: bayForm.name, slots: [] }] } : r)
    } : w));
    setBayDialog(false);
    toast.success("تم إضافة الباكية");
  };
  const deleteBay = (whId: string, roomId: string, bayId: string) => {
    setWarehouses(warehouses.map(w => w.id === whId ? {
      ...w, rooms: w.rooms.map(r => r.id === roomId ? { ...r, bays: r.bays.filter(b => b.id !== bayId) } : r)
    } : w));
    toast.success("تم حذف الباكية");
  };

  // Slot CRUD
  const openAddSlot = (whId: string, roomId: string, bayId: string) => { setParentWhId(whId); setParentRoomId(roomId); setParentBayId(bayId); setSlotForm({ name: "", type: "letter" }); setSlotDialog(true); };
  const saveSlot = () => {
    if (!slotForm.name) { toast.error("أدخل اسم الموقع"); return; }
    setWarehouses(warehouses.map(w => w.id === parentWhId ? {
      ...w, rooms: w.rooms.map(r => r.id === parentRoomId ? {
        ...r, bays: r.bays.map(b => b.id === parentBayId ? { ...b, slots: [...b.slots, { id: genId("S"), name: slotForm.name, type: slotForm.type }] } : b)
      } : r)
    } : w));
    setSlotDialog(false);
    toast.success("تم إضافة الموقع");
  };
  const deleteSlot = (whId: string, roomId: string, bayId: string, slotId: string) => {
    setWarehouses(warehouses.map(w => w.id === whId ? {
      ...w, rooms: w.rooms.map(r => r.id === parentRoomId ? {
        ...r, bays: r.bays.map(b => b.id === bayId ? { ...b, slots: b.slots.filter(s => s.id !== slotId) } : b)
      } : r)
    } : w));
    toast.success("تم حذف الموقع");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة المخازن" subtitle="هيكل المخازن المتعدد: مخزن > غرفة > باكية > موقع" actionLabel="مخزن جديد" onAction={openAddWh} />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="عدد المخازن" value={String(warehouses.length)} icon={WarehouseIcon} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي الغرف" value={String(totalRooms)} icon={Layers} iconColor="bg-info/10 text-info" />
        <StatCard title="إجمالي الباكيات" value={String(totalBays)} icon={Grid3X3} iconColor="bg-success/10 text-success" />
        <StatCard title="نسبة الإشغال" value={`${totalCapacity > 0 ? Math.round((totalUsed / totalCapacity) * 100) : 0}%`} icon={Box} iconColor="bg-warning/10 text-warning" />
      </div>

      {/* Warehouse Tree */}
      <div className="space-y-4">
        {warehouses.map(wh => (
          <Card key={wh.id} className="overflow-hidden">
            <CardHeader className="p-4 cursor-pointer hover:bg-muted/30 transition-colors" onClick={() => toggle(expanded, wh.id, setExpanded)}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {expanded.has(wh.id) ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronLeft className="h-5 w-5 text-muted-foreground" />}
                  <WarehouseIcon className="h-5 w-5 text-primary" />
                  <div>
                    <CardTitle className="text-base">{wh.name}</CardTitle>
                    <div className="flex items-center gap-2 mt-1">
                      <MapPin className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">{wh.location}</span>
                      <Badge variant="secondary" className="text-[10px]">{wh.type}</Badge>
                      <Badge variant="outline" className="text-[10px]">{wh.rooms.length} غرفة</Badge>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-left w-32">
                    <div className="text-xs text-muted-foreground mb-1">الإشغال: {wh.used}/{wh.capacity}</div>
                    <Progress value={wh.capacity > 0 ? (wh.used / wh.capacity) * 100 : 0} className="h-2" />
                  </div>
                  <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewWh(wh)}><Eye className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditWh(wh)}><Edit className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => deleteWh(wh.id)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              </div>
            </CardHeader>

            {expanded.has(wh.id) && (
              <CardContent className="p-4 pt-0 border-t border-border">
                <div className="mr-6 space-y-2 mt-3">
                  <Button variant="outline" size="sm" className="mb-3" onClick={() => openAddRoom(wh.id)}>
                    <Plus className="h-3 w-3 ml-1" /> إضافة غرفة
                  </Button>

                  {wh.rooms.map(room => (
                    <div key={room.id} className="border border-border rounded-lg overflow-hidden">
                      <div className="flex items-center justify-between p-3 bg-muted/20 cursor-pointer hover:bg-muted/40" onClick={() => toggle(expandedRooms, room.id, setExpandedRooms)}>
                        <div className="flex items-center gap-2">
                          {expandedRooms.has(room.id) ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                          <Layers className="h-4 w-4 text-info" />
                          <span className="font-medium text-sm">{room.name}</span>
                          <Badge variant="outline" className="text-[10px]">{room.bays.length} باكية</Badge>
                        </div>
                        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteRoom(wh.id, room.id)}><Trash2 className="h-3 w-3" /></Button>
                        </div>
                      </div>

                      {expandedRooms.has(room.id) && (
                        <div className="p-3 mr-6 space-y-2">
                          <Button variant="outline" size="sm" className="mb-2" onClick={() => openAddBay(wh.id, room.id)}>
                            <Plus className="h-3 w-3 ml-1" /> إضافة باكية
                          </Button>

                          {room.bays.map(bay => (
                            <div key={bay.id} className="border border-border/50 rounded-lg overflow-hidden">
                              <div className="flex items-center justify-between p-2 bg-muted/10 cursor-pointer hover:bg-muted/30" onClick={() => toggle(expandedBays, bay.id, setExpandedBays)}>
                                <div className="flex items-center gap-2">
                                  {expandedBays.has(bay.id) ? <ChevronDown className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
                                  <Grid3X3 className="h-3.5 w-3.5 text-success" />
                                  <span className="text-sm">{bay.name}</span>
                                  <Badge variant="secondary" className="text-[10px]">{bay.slots.length} موقع</Badge>
                                </div>
                                <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                                  <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => deleteBay(wh.id, room.id, bay.id)}><Trash2 className="h-3 w-3" /></Button>
                                </div>
                              </div>

                              {expandedBays.has(bay.id) && (
                                <div className="p-2 mr-6">
                                  <Button variant="outline" size="sm" className="mb-2 h-7 text-xs" onClick={() => openAddSlot(wh.id, room.id, bay.id)}>
                                    <Plus className="h-3 w-3 ml-1" /> إضافة موقع
                                  </Button>
                                  <div className="flex flex-wrap gap-2">
                                    {bay.slots.map(slot => (
                                      <div key={slot.id} className="flex items-center gap-1 bg-muted/50 rounded-md px-2 py-1 text-xs group/slot">
                                        <Box className="h-3 w-3 text-muted-foreground" />
                                        <span>{slot.name}</span>
                                        <Badge variant="outline" className="text-[9px] px-1 py-0">{slot.type === "number" ? "رقم" : "حرف"}</Badge>
                                        <Button variant="ghost" size="icon" className="h-5 w-5 opacity-0 group-hover/slot:opacity-100 text-destructive" onClick={() => deleteSlot(wh.id, room.id, bay.id, slot.id)}>
                                          <Trash2 className="h-2.5 w-2.5" />
                                        </Button>
                                      </div>
                                    ))}
                                    {bay.slots.length === 0 && <span className="text-xs text-muted-foreground">لا توجد مواقع</span>}
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                          {room.bays.length === 0 && <p className="text-xs text-muted-foreground">لا توجد باكيات</p>}
                        </div>
                      )}
                    </div>
                  ))}
                  {wh.rooms.length === 0 && <p className="text-sm text-muted-foreground">لا توجد غرف بعد</p>}
                </div>
              </CardContent>
            )}
          </Card>
        ))}
      </div>

      {/* Warehouse Dialog */}
      <Dialog open={whDialog} onOpenChange={setWhDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editWh ? "تعديل مخزن" : "مخزن جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>اسم المخزن</Label><Input value={whForm.name} onChange={e => setWhForm({ ...whForm, name: e.target.value })} /></div>
            <div><Label>الموقع</Label><Input value={whForm.location} onChange={e => setWhForm({ ...whForm, location: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>النوع</Label>
                <Select value={whForm.type} onValueChange={v => setWhForm({ ...whForm, type: v as Warehouse["type"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="عادي">عادي</SelectItem>
                    <SelectItem value="تبريد">تبريد</SelectItem>
                    <SelectItem value="خارجي">خارجي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>السعة</Label><Input type="number" value={whForm.capacity} onChange={e => setWhForm({ ...whForm, capacity: e.target.value })} /></div>
            </div>
            <div><Label>ملاحظات</Label><Textarea value={whForm.notes} onChange={e => setWhForm({ ...whForm, notes: e.target.value })} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={saveWh}>{editWh ? "حفظ" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Room Dialog */}
      <Dialog open={roomDialog} onOpenChange={setRoomDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إضافة غرفة</DialogTitle></DialogHeader>
          <div className="py-2"><Label>اسم الغرفة</Label><Input value={roomForm.name} onChange={e => setRoomForm({ name: e.target.value })} placeholder="مثال: غرفة الاسكوترات" /></div>
          <DialogFooter><Button onClick={saveRoom}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bay Dialog */}
      <Dialog open={bayDialog} onOpenChange={setBayDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إضافة باكية / رف</DialogTitle></DialogHeader>
          <div className="py-2"><Label>اسم الباكية</Label><Input value={bayForm.name} onChange={e => setBayForm({ name: e.target.value })} placeholder="مثال: باكية A أو رف 1" /></div>
          <DialogFooter><Button onClick={saveBay}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Slot Dialog */}
      <Dialog open={slotDialog} onOpenChange={setSlotDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إضافة موقع</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>اسم الموقع</Label><Input value={slotForm.name} onChange={e => setSlotForm({ ...slotForm, name: e.target.value })} placeholder="مثال: A-01 أو 1-05" /></div>
            <div>
              <Label>نوع الترقيم</Label>
              <Select value={slotForm.type} onValueChange={v => setSlotForm({ ...slotForm, type: v as "number" | "letter" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="letter">حروف (A, B, C)</SelectItem>
                  <SelectItem value="number">أرقام (1, 2, 3)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={saveSlot}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Warehouse Dialog */}
      <Dialog open={!!viewWh} onOpenChange={() => setViewWh(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل المخزن - {viewWh?.name}</DialogTitle></DialogHeader>
          {viewWh && (
            <div className="space-y-3 py-2">
              {[
                { label: "كود المخزن", value: viewWh.id },
                { label: "الاسم", value: viewWh.name },
                { label: "الموقع", value: viewWh.location },
                { label: "النوع", value: viewWh.type },
                { label: "السعة", value: `${viewWh.capacity} وحدة` },
                { label: "المستخدم", value: `${viewWh.used} وحدة (${viewWh.capacity > 0 ? Math.round((viewWh.used / viewWh.capacity) * 100) : 0}%)` },
                { label: "عدد الغرف", value: String(viewWh.rooms.length) },
                { label: "عدد الباكيات", value: String(viewWh.rooms.reduce((s, r) => s + r.bays.length, 0)) },
                { label: "عدد المواقع", value: String(viewWh.rooms.reduce((s, r) => s + r.bays.reduce((s2, b) => s2 + b.slots.length, 0), 0)) },
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border/50 pb-2">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-sm font-medium">{r.value}</span>
                </div>
              ))}
              {viewWh.notes && (
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">ملاحظات</span>
                  <span className="text-sm">{viewWh.notes}</span>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
