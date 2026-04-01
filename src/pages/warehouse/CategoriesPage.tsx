import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChevronLeft, Package } from "lucide-react";

const categories = [
  {
    name: "محركات كهربائية", count: 45, children: [
      { name: "محركات 1 فاز", count: 15 },
      { name: "محركات 3 فاز", count: 20 },
      { name: "محركات DC", count: 10 },
    ]
  },
  {
    name: "مضخات", count: 30, children: [
      { name: "مضخات مياه", count: 18 },
      { name: "مضخات زيت", count: 12 },
    ]
  },
  {
    name: "كابلات", count: 25, children: [
      { name: "كابلات نحاس", count: 15 },
      { name: "كابلات ألمنيوم", count: 10 },
    ]
  },
  {
    name: "قطع غيار", count: 120, children: [
      { name: "سيور", count: 35 },
      { name: "رولمان بلي", count: 45 },
      { name: "جوانات", count: 40 },
    ]
  },
];

export default function CategoriesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="شجرة الأصناف" subtitle="المنتج - بلد المنشأ - الصنف الأم - قطع الغيار" actionLabel="تصنيف جديد" onAction={() => {}} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat) => (
          <Card key={cat.name}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center justify-between">
                <span className="flex items-center gap-2"><Package className="h-5 w-5 text-primary" />{cat.name}</span>
                <span className="text-sm text-muted-foreground">{cat.count} صنف</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {cat.children.map((child) => (
                  <div key={child.name} className="flex items-center justify-between p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors cursor-pointer">
                    <span className="flex items-center gap-2 text-sm">
                      <ChevronLeft className="h-4 w-4 text-muted-foreground" />
                      {child.name}
                    </span>
                    <span className="text-xs text-muted-foreground">{child.count} صنف</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
