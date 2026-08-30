import { useEffect, useState } from "react";
import { ContainerTypesManager } from "@/components/container3d/ContainerTypesManager";
import { ContainerTypePicker } from "@/components/container3d/ContainerTypePicker";
import { CONTAINER_TYPES_EVENT, loadContainerTypes, type ContainerType } from "@/lib/container/containerTypesStorage";

export default function ContainerTypesPage() {
  const [types, setTypes] = useState<ContainerType[]>(() => loadContainerTypes());
  const [selected, setSelected] = useState("");

  /* نتابع أي تعديل في الأنواع لتتحدث المجسمات فوراً بالأبعاد الجديدة */
  useEffect(() => {
    const sync = () => setTypes(loadContainerTypes());
    window.addEventListener(CONTAINER_TYPES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CONTAINER_TYPES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">أنواع الحاويات</h1>
        <p className="text-sm text-muted-foreground">
          كل الأبعاد تُحفظ بالمليمتر وتُعرض بالمتر. عدّل الأبعاد والحمولة وفتحة الباب حسب حاوياتك الفعلية — المحرك
          يستخدم هذه القيم مباشرة في التحميل والتحقق، والمجسمات أدناه ترسم الأبعاد الحقيقية لكل نوع.
        </p>
      </div>

      <ContainerTypePicker
        types={types.filter((t) => t.isActive)}
        selectedId={selected}
        onSelect={setSelected}
        title="الحاويات المتاحة — مجسمات بالأبعاد الحقيقية"
      />

      <ContainerTypesManager />
    </div>
  );
}
