import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Bot, Brain, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { SystemChatPanel } from "@/components/ai/SystemChatPanel";
import { AI_LEARNING_EVENT, learningStats, resetLearning, type LearningStats } from "@/lib/ai/learning";
import { buildSystemSnapshot } from "@/lib/ai/systemIndex";
import {
  COMPANY_MODEL_EVENT,
  getCompanyModelStatus,
  trainCompanyModel,
  type CompanyModelStatus,
} from "@/lib/ai/companyModel";

const INTENT_LABEL: Record<string, string> = {
  sales_summary: "المبيعات",
  profit_summary: "الأرباح",
  forecast_sales: "توقع المبيعات",
  forecast_profit: "توقع الأرباح",
  top_products: "أفضل المنتجات",
  worst_products: "أقل المنتجات",
  top_customers: "أكبر العملاء",
  receivables: "مديونيات العملاء",
  payables: "مستحقات الموردين",
  inventory: "المخزون",
  low_stock: "أصناف ناقصة",
  dead_stock: "مخزون راكد",
  purchases_summary: "المشتريات",
  supplier_summary: "الموردين",
  returns: "المرتجعات",
  anomalies: "شهور شاذة",
  containers: "الحاويات",
  hr_summary: "الموظفين",
  attendance: "الحضور",
  leaves: "الإجازات",
  tasks: "المهام",
  treasury: "الخزينة",
  lookup_employee: "موظف",
  lookup_invoice: "فاتورة",
  overview: "نظرة عامة",
  help: "المساعدة",
  unknown: "غير مفهوم",
};

export default function AiAssistantPage() {
  const [stats, setStats] = useState<LearningStats>(() => learningStats());
  const [snapshotAt, setSnapshotAt] = useState<string>("");
  const [model, setModel] = useState<CompanyModelStatus>(() => getCompanyModelStatus());

  useEffect(() => {
    const refresh = () => setStats(learningStats());
    const refreshModel = () => setModel(getCompanyModelStatus());
    window.addEventListener(AI_LEARNING_EVENT, refresh);
    window.addEventListener(COMPANY_MODEL_EVENT, refreshModel);
    setSnapshotAt(buildSystemSnapshot().builtAt);
    try {
      setModel(trainCompanyModel());
    } catch {
      refreshModel();
    }
    return () => {
      window.removeEventListener(AI_LEARNING_EVENT, refresh);
      window.removeEventListener(COMPANY_MODEL_EVENT, refreshModel);
    };
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Bot className="h-5 w-5" />
          شات AI السيستم
        </h1>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card className="overflow-hidden">
          <CardContent className="p-3">
            <SystemChatPanel />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">موديل الشركة</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11px] text-muted-foreground">
              {model.trainedAt > 0 && (
                <p>آخر تدريب: {new Date(model.trainedAt).toLocaleString("ar-EG")}</p>
              )}
              <Button
                size="sm"
                variant="outline"
                className="h-7 w-full text-[11px]"
                onClick={() => {
                  setModel(trainCompanyModel(true));
                  toast.success("تم إعادة تدريب فهرس الشركة");
                }}
              >
                إعادة تدريب الفهرس
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <Brain className="h-4 w-4" />
                التعلّم المستمر
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-muted-foreground">دقة الفهم من تقييمك</span>
                  <span className="font-semibold">{stats.accuracyPct.toFixed(0)}%</span>
                </div>
                <Progress value={stats.accuracyPct} className="h-1.5" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Stat label="أسئلة" value={stats.totalAsked} />
                <Stat label="تقييم إيجابي" value={stats.upCount} />
                <Stat label="تصحيحات" value={stats.downCount} />
                <Stat label="قواعد متعلّمة" value={stats.learnedRoutes + stats.learnedWords} />
              </div>

              {stats.topIntents.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold">أكثر التحليلات استخداماً</p>
                    <div className="flex flex-wrap gap-1">
                      {stats.topIntents.map((i) => (
                        <Badge key={i.intent} variant="secondary" className="text-[10px]">
                          {INTENT_LABEL[i.intent] ?? i.intent} · {i.count}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <Button
                size="sm"
                variant="ghost"
                className="w-full gap-1 text-[11px] text-destructive"
                onClick={() => {
                  resetLearning();
                  setStats(learningStats());
                  toast.success("تم تصفير ذاكرة التعلّم");
                }}
              >
                <Trash2 className="h-3 w-3" />
                تصفير ذاكرة التعلّم
              </Button>
            </CardContent>
          </Card>

          {stats.recentQuestions.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">آخر الأسئلة</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {stats.recentQuestions.map((q, i) => (
                  <div key={i} className="text-[11px]">
                    <div className="truncate">{q.q}</div>
                    <div className="text-muted-foreground">
                      {INTENT_LABEL[q.intent] ?? q.intent} ·{" "}
                      {new Date(q.at).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <TrendingUp className="h-4 w-4" />
                مصدر الأرقام
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-[11px] text-muted-foreground">
              {snapshotAt && <p>آخر بناء للفهرس: {new Date(snapshotAt).toLocaleString("ar-EG")}</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-muted/40 p-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className="text-base font-bold">{value.toLocaleString("ar-EG")}</div>
    </div>
  );
}
