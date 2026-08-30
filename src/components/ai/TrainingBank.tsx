import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BookOpen } from "lucide-react";
import {
  askTrainingQuestion,
  TRAINING_COUNT,
  TRAINING_INTENT_LABEL,
  TRAINING_QUESTIONS,
  type TrainingQuestion,
} from "@/lib/ai/trainingCorpus";
import { normalizeAr } from "@/lib/ai/arabic";

const INTENTS = Object.keys(TRAINING_INTENT_LABEL);

export function TrainingBank() {
  const [intent, setIntent] = useState<string>("all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of TRAINING_QUESTIONS) {
      map.set(row.intent, (map.get(row.intent) ?? 0) + 1);
    }
    return map;
  }, []);

  const rows = useMemo(() => {
    const needle = normalizeAr(q);
    return TRAINING_QUESTIONS.filter((row) => {
      if (intent !== "all" && row.intent !== intent) return false;
      if (!needle) return true;
      return normalizeAr(row.q).includes(needle);
    });
  }, [intent, q]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-sm">
          <BookOpen className="h-4 w-4" />
          بنك تدريب الأسئلة
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{TRAINING_COUNT.toLocaleString("ar-EG")} سؤال</Badge>
          <span className="text-[11px] text-muted-foreground">اضغط سؤال عشان يتبعت للشات</span>
        </div>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث في الأسئلة…"
          className="h-8 text-xs"
        />
        <div className="flex flex-wrap gap-1">
          <Chip active={intent === "all"} onClick={() => setIntent("all")} label={`الكل · ${TRAINING_COUNT}`} />
          {INTENTS.map((id) => (
            <Chip
              key={id}
              active={intent === id}
              onClick={() => setIntent(id)}
              label={`${TRAINING_INTENT_LABEL[id]} · ${counts.get(id) ?? 0}`}
            />
          ))}
        </div>
        <ScrollArea className="h-64 rounded-md border">
          <div className="space-y-1 p-2">
            {rows.slice(0, 200).map((row) => (
              <QuestionRow key={row.q} row={row} />
            ))}
            {rows.length > 200 && (
              <p className="px-1 py-1 text-[10px] text-muted-foreground">
                ظاهر 200 من {rows.length.toLocaleString("ar-EG")} — ضيّق البحث أو القسم
              </p>
            )}
            {!rows.length && <p className="p-2 text-xs text-muted-foreground">مفيش سؤال مطابق</p>}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "default" : "outline"}
      className="h-6 px-2 text-[10px]"
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

function QuestionRow({ row }: { row: TrainingQuestion }) {
  return (
    <button
      type="button"
      className="block w-full rounded-md px-2 py-1.5 text-right text-[11px] hover:bg-muted"
      onClick={() => askTrainingQuestion(row.q)}
    >
      <span className="block">{row.q}</span>
      <span className="text-[10px] text-muted-foreground">{TRAINING_INTENT_LABEL[row.intent]}</span>
    </button>
  );
}
