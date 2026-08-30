import { Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useVoiceNavigation } from "@/hooks/useVoiceNavigation";
import { cn } from "@/lib/utils";

export function VoiceQuickSearchButton() {
  const { supported, listening, interim, toggleListening } = useVoiceNavigation({
    showListenToast: true,
  });

  if (!supported) return null;

  const tip = listening
    ? interim
      ? `يسمع: ${interim}`
      : "يستمع… اضغط للإيقاف"
    : "بحث صوتي — قل اسم الصفحة (مثل: شجرة الحسابات)";

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleListening}
            className={cn(
              "relative text-muted-foreground hover:text-foreground",
              listening && "text-destructive hover:text-destructive"
            )}
            aria-label={listening ? "إيقاف الاستماع" : "بحث صوتي سريع"}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            {listening && (
              <span className="absolute inset-0 rounded-md animate-ping bg-destructive/20 pointer-events-none" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[220px] text-center">
          {tip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
