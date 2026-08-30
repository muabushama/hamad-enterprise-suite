import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Bot, Maximize2 } from "lucide-react";
import { SystemChatPanel } from "@/components/ai/SystemChatPanel";

/** زر عائم لشات AI السيستم — متاح من أي صفحة، ومخفي داخل صفحته */
export function AiFloatingChat() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  if (pathname.startsWith("/ai/assistant")) return null;

  return (
    <>
      <Button
        size="icon"
        className="no-print fixed bottom-5 start-5 z-40 h-12 w-12 rounded-full shadow-lg"
        onClick={() => setOpen(true)}
        title="شات AI السيستم"
      >
        <Bot className="h-5 w-5" />
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="flex w-full flex-col gap-3 sm:max-w-lg" dir="rtl">
          <SheetHeader className="space-y-1 text-right">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4" />
              شات AI السيستم
              <Button asChild size="sm" variant="ghost" className="ms-auto h-7 gap-1 px-2 text-[11px]">
                <Link to="/ai/assistant" onClick={() => setOpen(false)}>
                  <Maximize2 className="h-3 w-3" />
                  الصفحة الكاملة
                </Link>
              </Button>
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1">
            <SystemChatPanel />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
