import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Crosshair, RefreshCw } from "lucide-react";
import { detectObject, type BoundingBox, type DetectionResult, type Point } from "@/lib/vision/measurement";

/**
 * لوحة قياس الصورة: تكتشف المنتج تلقائياً وترسم Bounding Box،
 * ويرسم المستخدم خط المرجع بنقرتين لتحويل البكسل إلى مليمتر.
 */
export function ImageMeasureCanvas({
  src,
  onDetection,
  onReferenceChange,
  mmPerPixel,
}: {
  src: string;
  onDetection: (detection: DetectionResult | null) => void;
  onReferenceChange: (points: [Point, Point] | null) => void;
  mmPerPixel: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [detection, setDetection] = useState<DetectionResult | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [threshold, setThreshold] = useState(42);
  const [displayScale, setDisplayScale] = useState(1);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      const det = detectObject(img, { threshold });
      setDetection(det);
      onDetection(det);
      draw(img, det, points);
    };
    img.src = src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, threshold]);

  useEffect(() => {
    if (imgRef.current) draw(imgRef.current, detection, points);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, detection, mmPerPixel]);

  const draw = (img: HTMLImageElement, det: DetectionResult | null, pts: Point[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maxW = 620;
    const scale = Math.min(1, maxW / img.naturalWidth);
    setDisplayScale(scale);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    if (det) {
      const b: BoundingBox = det.box;
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x * scale, b.y * scale, b.width * scale, b.height * scale);
      ctx.fillStyle = "rgba(14,165,233,0.12)";
      ctx.fillRect(b.x * scale, b.y * scale, b.width * scale, b.height * scale);

      if (mmPerPixel > 0) {
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 13px system-ui";
        ctx.fillText(
          `${Math.round(b.width * mmPerPixel)} mm`,
          b.x * scale + 4,
          (b.y + b.height) * scale + 16
        );
        ctx.save();
        ctx.translate(b.x * scale - 6, b.y * scale + (b.height * scale) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(`${Math.round(b.height * mmPerPixel)} mm`, 0, 0);
        ctx.restore();
      }
    }

    if (pts.length) {
      ctx.strokeStyle = "#dc2626";
      ctx.fillStyle = "#dc2626";
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const x = p.x * scale;
        const y = p.y * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        ctx.fillRect(x - 3, y - 3, 6, 6);
      });
      if (pts.length === 2) ctx.stroke();
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width / displayScale;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height / displayScale;
    const next = points.length >= 2 ? [{ x, y }] : [...points, { x, y }];
    setPoints(next);
    onReferenceChange(next.length === 2 ? [next[0], next[1]] : null);
  };

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        className="w-full cursor-crosshair rounded-lg border bg-muted"
      />
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Badge variant="secondary" className="gap-1 text-[11px]">
          <Crosshair className="h-3 w-3" />
          {points.length === 0
            ? "اضغط نقطتين على طرفي المرجع (ورقة A4 / مسطرة / ماركر)"
            : points.length === 1
              ? "اضغط النقطة الثانية"
              : "تم تحديد المرجع"}
        </Badge>
        {detection && (
          <Badge variant="outline" className="text-[11px]">
            العزل عن الخلفية {(detection.separation * 100).toFixed(0)}% · تغطية{" "}
            {(detection.coverage * 100).toFixed(0)}%
          </Badge>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-2 text-[11px]"
          onClick={() => {
            setPoints([]);
            onReferenceChange(null);
          }}
        >
          <RefreshCw className="h-3 w-3" />
          إعادة تحديد المرجع
        </Button>
        <div className="ms-auto flex items-center gap-1">
          <span className="text-[11px] text-muted-foreground">حساسية العزل</span>
          <input
            type="range"
            min={15}
            max={110}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-28"
          />
        </div>
      </div>
    </div>
  );
}
