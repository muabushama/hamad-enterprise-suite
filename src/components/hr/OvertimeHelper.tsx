import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";

export function OvertimeHelper({
  defaultMonthly = "12000",
  monthDays = 30,
  shiftHours = 11,
  afterHour = 12,
}: {
  defaultMonthly?: string;
  monthDays?: number;
  shiftHours?: number;
  afterHour?: number;
}) {
  const [monthly, setMonthly] = useState(() => String(defaultMonthly || "12000").replace(/,/g, ""));
  const days = monthDays > 0 ? monthDays : 30;
  const hours = shiftHours > 0 ? shiftHours : 11;
  const after = afterHour > 0 ? afterHour : 12;
  const m = n(monthly);
  const daily = days ? m / days : 0;
  const hourly = hours ? daily / hours : 0;
  const perMinute = hourly / 60;
  const value120 = perMinute * 120;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">
          محول الوقت الإضافي ({days} يوماً × وردية {hours} ساعة — الإضافي بعد الساعة {after})
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-5">
        <div>
          <Label className="text-xs">مرتب شهري مرجعي</Label>
          <Input className="bg-slate-100" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs">يومي ÷ {days}</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(daily)} />
        </div>
        <div>
          <Label className="text-xs">ساعة ÷ {hours}</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(hourly)} />
        </div>
        <div>
          <Label className="text-xs">÷ 60 (دقيقة)</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(perMinute)} />
        </div>
        <div>
          <Label className="text-xs">× 120 دقيقة</Label>
          <Input readOnly className="bg-amber-50 font-semibold" value={fmtMoney(value120)} />
        </div>
      </CardContent>
    </Card>
  );
}
