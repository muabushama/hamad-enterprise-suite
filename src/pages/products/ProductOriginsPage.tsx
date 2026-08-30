import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Globe, Search, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  ensureWorldCountriesPersisted,
  saveOriginCountries,
  originId,
  isWorldCountry,
  WORLD_COUNTRIES,
  rememberDeletedOriginName,
  forgetDeletedOriginName,
  type OriginCountry,
} from "@/lib/originCountriesStorage";

export default function ProductOriginsPage() {
  const [countries, setCountries] = useState<OriginCountry[]>(() => ensureWorldCountriesPersisted());
  const [form, setForm] = useState({ name: "", code: "" });
  const [query, setQuery] = useState("");

  useEffect(() => {
    // ثبّت القائمة الكاملة عند فتح القسم
    const all = ensureWorldCountriesPersisted();
    setCountries(all);
  }, []);

  useEffect(() => {
    saveOriginCountries(countries);
  }, [countries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.code || "").toLowerCase().includes(q)
    );
  }, [countries, query]);

  const customCount = countries.filter((c) => !isWorldCountry(c.name)).length;

  const addCountry = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم البلد");
      return;
    }
    const name = form.name.trim();
    if (countries.some((c) => c.name === name)) {
      toast.error("هذا البلد موجود بالفعل في القائمة");
      return;
    }
    forgetDeletedOriginName(name);
    setCountries((prev) =>
      [
        { id: originId(), name, code: form.code.trim() || undefined },
        ...prev,
      ].sort((a, b) => a.name.localeCompare(b.name, "ar"))
    );
    setForm({ name: "", code: "" });
    toast.success("تمت إضافة بلد المنشأ");
  };

  const restoreAll = () => {
    const all = ensureWorldCountriesPersisted();
    setCountries(all);
    toast.success(`تم استعادة كل الدول (${WORLD_COUNTRIES.length} دولة)`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="بلد المنشأ"
        subtitle={`قائمة كاملة بكل دول العالم (${countries.length} بلد) — مستخدمة في اختيار المنتج والفواتير`}
      />

      <Card className="max-w-3xl">
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-lg">إضافة بلد مخصص</CardTitle>
          <Button type="button" variant="outline" size="sm" className="gap-1" onClick={restoreAll}>
            <RefreshCw className="h-3.5 w-3.5" />
            استعادة كل الدول
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            الدول الأساسية ({WORLD_COUNTRIES.length}) مثبتة ولا تُحذف. يمكنك إضافة أسماء مخصصة إضافية.
            {customCount > 0 ? ` · مخصص: ${customCount}` : ""}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>اسم البلد</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: منطقة حرة…"
              />
            </div>
            <div>
              <Label>كود البلد (اختياري)</Label>
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="CN"
                dir="ltr"
              />
            </div>
          </div>
          <Button onClick={addCountry}>
            <Plus className="h-4 w-4 ml-1" />
            إضافة بلد
          </Button>
        </CardContent>
      </Card>

      <div className="max-w-4xl space-y-3">
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pr-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في الدول… مثال: ص ← الصين، الصومال"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          عرض {filtered.length} من {countries.length} بلد
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground col-span-full">لا توجد نتائج مطابقة</p>
          ) : (
            filtered.map((c) => {
              const builtin = isWorldCountry(c.name);
              return (
                <Card key={c.id}>
                  <CardContent className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-medium truncate">{c.name}</span>
                      {c.code && (
                        <Badge variant="outline" className="text-xs font-mono shrink-0">
                          {c.code}
                        </Badge>
                      )}
                      {builtin ? (
                        <Badge variant="secondary" className="text-[10px] shrink-0">
                          أساسي
                        </Badge>
                      ) : null}
                    </div>
                    {!builtin ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive shrink-0"
                        onClick={() => {
                          rememberDeletedOriginName(c.name);
                          setCountries(countries.filter((x) => x.id !== c.id));
                        }}
                        title="حذف المخصص"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
