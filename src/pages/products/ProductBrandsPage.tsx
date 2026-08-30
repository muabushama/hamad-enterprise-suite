import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Trash2, Edit } from "lucide-react";
import { toast } from "sonner";
import { MindMapTree, type MindMapNodeData, type MindMapTone } from "@/components/MindMapTree";
import {
  loadBrands,
  saveBrands,
  metaId,
  addChildToBrandTree,
  removeFromBrandTree,
  renameInBrandTree,
  nextBrandLevel,
  BRAND_LEVEL_LABELS,
  type ProductBrand,
  type BrandTreeNode,
  type BrandNodeLevel,
} from "@/lib/productMetaStorage";

function levelTone(level: BrandNodeLevel): MindMapTone {
  if (level === "type") return "type";
  if (level === "model") return "model";
  if (level === "series") return "series";
  if (level === "variant") return "variant";
  return "leaf";
}

function countNodes(nodes: BrandTreeNode[]): number {
  return nodes.reduce((s, n) => s + 1 + countNodes(n.children), 0);
}

export default function ProductBrandsPage() {
  const [brands, setBrands] = useState<ProductBrand[]>(() => loadBrands());
  const [form, setForm] = useState({ name: "", description: "" });
  const [editItem, setEditItem] = useState<ProductBrand | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [renameDialog, setRenameDialog] = useState<{ brandId: string; nodeId: string; name: string } | null>(
    null
  );
  const [childDialog, setChildDialog] = useState<{
    brandId: string;
    parentId: string | null;
    level: BrandNodeLevel;
  } | null>(null);
  const [childName, setChildName] = useState("");

  useEffect(() => {
    saveBrands(brands);
  }, [brands]);

  const openAddChild = (brandId: string, parentId: string | null, level: BrandNodeLevel) => {
    setChildDialog({ brandId, parentId, level });
    setChildName("");
  };

  const mapNode = (brandId: string, node: BrandTreeNode): MindMapNodeData => {
    const nextLvl = nextBrandLevel(node.level);
    return {
      id: node.id,
      title: node.name,
      subtitle: BRAND_LEVEL_LABELS[node.level],
      badge: node.children.length || undefined,
      tone: levelTone(node.level),
      defaultExpanded: true,
      actions: (
        <>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 text-xs"
            onClick={() => openAddChild(brandId, node.id, nextLvl)}
          >
            <Plus className="h-3 w-3 ml-0.5" />
            {BRAND_LEVEL_LABELS[nextLvl]}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setRenameDialog({ brandId, nodeId: node.id, name: node.name })}
          >
            <Edit className="h-3 w-3 ml-0.5" />
            تعديل
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-destructive"
            onClick={() => {
              setBrands(
                brands.map((br) =>
                  br.id === brandId
                    ? { ...br, children: removeFromBrandTree(br.children, node.id) }
                    : br
                )
              );
              toast.success("تم الحذف");
            }}
          >
            <Trash2 className="h-3 w-3 ml-0.5" />
            حذف
          </Button>
        </>
      ),
      children: node.children.map((c) => mapNode(brandId, c)),
    };
  };

  const mindRoots: MindMapNodeData[] = useMemo(
    () =>
      brands.map((b) => ({
        id: b.id,
        title: b.name,
        subtitle: b.description || "علامة تجارية",
        badge: countNodes(b.children),
        tone: "root" as const,
        defaultExpanded: true,
        actions: (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-7 text-xs"
              onClick={() => openAddChild(b.id, null, "type")}
            >
              <Plus className="h-3 w-3 ml-0.5" />
              نوع
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setEditItem(b);
                setForm({ name: b.name, description: b.description || "" });
                setEditOpen(true);
              }}
            >
              <Edit className="h-3 w-3 ml-0.5" />
              تعديل
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-destructive"
              onClick={() => {
                setBrands(brands.filter((x) => x.id !== b.id));
                toast.success("تم حذف العلامة");
              }}
            >
              <Trash2 className="h-3 w-3 ml-0.5" />
              حذف
            </Button>
          </>
        ),
        children: b.children.map((n) => mapNode(b.id, n)),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brands]
  );

  const addBrand = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم العلامة التجارية");
      return;
    }
    if (brands.some((b) => b.name.trim() === form.name.trim())) {
      toast.error("هذه العلامة موجودة بالفعل");
      return;
    }
    const row: ProductBrand = {
      id: metaId("B"),
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      children: [],
    };
    setBrands([row, ...brands]);
    setForm({ name: "", description: "" });
    toast.success("تمت إضافة العلامة — أضف الأنواع والموديلات من الخريطة");
  };

  const saveEdit = () => {
    if (!editItem || !form.name.trim()) {
      toast.error("أدخل اسم العلامة التجارية");
      return;
    }
    if (brands.some((b) => b.id !== editItem.id && b.name.trim() === form.name.trim())) {
      toast.error("هذه العلامة موجودة بالفعل");
      return;
    }
    setBrands(
      brands.map((b) =>
        b.id === editItem.id
          ? { ...b, name: form.name.trim(), description: form.description.trim() || undefined }
          : b
      )
    );
    setEditOpen(false);
    setEditItem(null);
    setForm({ name: "", description: "" });
    toast.success("تم تعديل العلامة التجارية");
  };

  const saveChild = () => {
    if (!childDialog || !childName.trim()) {
      toast.error("أدخل الاسم");
      return;
    }
    const child: BrandTreeNode = {
      id: metaId("BN"),
      name: childName.trim(),
      level: childDialog.level,
      children: [],
    };
    setBrands(
      brands.map((b) =>
        b.id === childDialog.brandId
          ? { ...b, children: addChildToBrandTree(b.children, childDialog.parentId, child) }
          : b
      )
    );
    const lvl = childDialog.level;
    setChildDialog(null);
    setChildName("");
    toast.success(`تمت إضافة ${BRAND_LEVEL_LABELS[lvl]}`);
  };

  const saveRename = () => {
    if (!renameDialog || !renameDialog.name.trim()) {
      toast.error("أدخل الاسم");
      return;
    }
    setBrands(
      brands.map((br) =>
        br.id === renameDialog.brandId
          ? {
              ...br,
              children: renameInBrandTree(br.children, renameDialog.nodeId, renameDialog.name.trim()),
            }
          : br
      )
    );
    setRenameDialog(null);
    toast.success("تم التعديل");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="العلامات التجارية"
        subtitle="خريطة ذهنية من فوق لتحت: علامة ← نوع ← موديل ← تفريعات — كل مستوى بلون مختلف"
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">إضافة علامة تجارية</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>اسم العلامة</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: Bosch"
              />
            </div>
            <div>
              <Label>وصف مختصر</Label>
              <Textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="اختياري"
              />
            </div>
          </div>
          <Button onClick={addBrand}>
            <Plus className="h-4 w-4 ml-1" />
            إضافة علامة
          </Button>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-base font-semibold mb-3">خريطة العلامات والتفريعات</h2>
        <MindMapTree
          roots={mindRoots}
          emptyMessage="لا توجد علامات تجارية — أضف علامة من الأعلى"
        />
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تعديل العلامة التجارية</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>اسم العلامة</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>وصف مختصر</Label>
              <Textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={saveEdit}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!renameDialog} onOpenChange={(v) => !v && setRenameDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تعديل اسم التفريعة</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label>الاسم</Label>
            <Input
              value={renameDialog?.name || ""}
              onChange={(e) =>
                renameDialog && setRenameDialog({ ...renameDialog, name: e.target.value })
              }
              onKeyDown={(e) => e.key === "Enter" && saveRename()}
            />
          </div>
          <DialogFooter>
            <Button onClick={saveRename}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!childDialog} onOpenChange={(v) => !v && setChildDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              إضافة {childDialog ? BRAND_LEVEL_LABELS[childDialog.level] : "تفريعة"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>المستوى</Label>
              <Select
                value={childDialog?.level || "type"}
                onValueChange={(v) =>
                  childDialog && setChildDialog({ ...childDialog, level: v as BrandNodeLevel })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(BRAND_LEVEL_LABELS) as BrandNodeLevel[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {BRAND_LEVEL_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الاسم</Label>
              <Input
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="مثال: محركات / HP-5 / سلسلة A"
                onKeyDown={(e) => e.key === "Enter" && saveChild()}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={saveChild}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
