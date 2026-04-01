import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/StatCard";
import { BarChart3, TrendingUp, TrendingDown, DollarSign } from "lucide-react";

export default function FinancialReportsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="التقارير المالية" subtitle="ملخص الأداء المالي والتقارير" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="إجمالي الإيرادات" value="4,500,000 ج.م" icon={TrendingUp} iconColor="bg-success/10 text-success" />
        <StatCard title="إجمالي المصروفات" value="2,800,000 ج.م" icon={TrendingDown} iconColor="bg-destructive/10 text-destructive" />
        <StatCard title="صافي الربح" value="1,700,000 ج.م" icon={DollarSign} iconColor="bg-primary/10 text-primary" />
        <StatCard title="هامش الربح" value="37.8%" icon={BarChart3} iconColor="bg-info/10 text-info" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-lg">ملخص المبيعات الشهري</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {["يناير", "فبراير", "مارس"].map((month, i) => {
                const values = [980000, 1120000, 1250000];
                const max = 1250000;
                return (
                  <div key={month} className="space-y-1">
                    <div className="flex justify-between text-sm"><span>{month}</span><span className="font-medium">{values[i].toLocaleString()} ج.م</span></div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${(values[i] / max) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">توزيع المصروفات</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {[
                { name: "رواتب", pct: 45, color: "bg-primary" },
                { name: "إيجارات", pct: 20, color: "bg-info" },
                { name: "شحن ونقل", pct: 18, color: "bg-warning" },
                { name: "صيانة", pct: 10, color: "bg-success" },
                { name: "أخرى", pct: 7, color: "bg-muted-foreground" },
              ].map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex justify-between text-sm"><span>{item.name}</span><span className="font-medium">{item.pct}%</span></div>
                  <div className="h-3 bg-muted rounded-full overflow-hidden">
                    <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
