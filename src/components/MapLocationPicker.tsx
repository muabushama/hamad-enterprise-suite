import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MapPin, Crosshair } from "lucide-react";
import { toast } from "sonner";
import { buildMapsUrl, parseLatLng, toGoogleMapsUrl } from "@/lib/mapsLocation";

type Props = {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
};

const CAIRO = { lat: 30.0444, lng: 31.2357 };

export function MapLocationPicker({ value, onChange, label = "رابط الخرائط (Google Maps)" }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(parseLatLng(value));
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      delete (L.Icon.Default.prototype as { _getIconUrl?: unknown })._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });
      if (cancelled || !mapEl.current) return;
      const start = parseLatLng(value) || CAIRO;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      const map = L.map(mapEl.current).setView([start.lat, start.lng], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);
      const marker = L.marker([start.lat, start.lng], { draggable: true }).addTo(map);
      const setPos = (lat: number, lng: number) => {
        setPicked({ lat, lng });
        marker.setLatLng([lat, lng]);
      };
      map.on("click", (e: { latlng: { lat: number; lng: number } }) => setPos(e.latlng.lat, e.latlng.lng));
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        setPos(p.lat, p.lng);
      });
      mapRef.current = map;
      markerRef.current = marker;
      setPicked(start);
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [open, value]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("المتصفح لا يدعم تحديد الموقع");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPicked({ lat, lng });
        onChange(buildMapsUrl(lat, lng));
        if (mapRef.current) {
          mapRef.current.setView([lat, lng], 17);
          markerRef.current?.setLatLng([lat, lng]);
        }
        toast.success("تم جلب موقعك الحالي وحفظ الرابط");
      },
      () => toast.error("تعذر قراءة الموقع — اسمح بالـ GPS"),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const searchPlace = async () => {
    const q = query.trim();
    if (!q) return;
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`,
      { headers: { Accept: "application/json" } }
    );
    const data = (await r.json()) as Array<{ lat: string; lon: string }>;
    if (!data[0] || !mapRef.current) return;
    const lat = Number(data[0].lat);
    const lng = Number(data[0].lon);
    mapRef.current.setView([lat, lng], 15);
    markerRef.current?.setLatLng([lat, lng]);
    setPicked({ lat, lng });
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0"
          title="اختيار الموقع على الخريطة"
          onClick={() => setOpen(true)}
        >
          <MapPin className="h-5 w-5 text-primary" />
        </Button>
        <Input
          className="min-w-0 w-full flex-1"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="أو إحداثيات مثل 30.0444,31.2357 — الصق لينك Google Maps"
        />
        <Button type="button" variant="outline" className="w-full justify-center gap-1 sm:w-auto sm:shrink-0" onClick={() => setOpen(true)}>
          فتح الخرائط
        </Button>
        <Button type="button" variant="secondary" className="w-full justify-center gap-1 sm:w-auto sm:shrink-0" onClick={useCurrentLocation}>
          <Crosshair className="h-4 w-4" />
          موقعي الحالي
        </Button>
        {value && (
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto sm:shrink-0"
            onClick={() => {
              const url = toGoogleMapsUrl(value);
              if (url) window.open(url, "_blank", "noopener,noreferrer");
            }}
          >
            عرض
          </Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        اضغط «فتح الخرائط» واختر الموقع على الخريطة فيتحط اللينك تلقائي.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن مكان…"
              onKeyDown={(e) => e.key === "Enter" && void searchPlace()}
            />
            <Button type="button" onClick={() => void searchPlace()}>
              بحث
            </Button>
            <Button type="button" variant="secondary" onClick={useCurrentLocation}>
              موقعي الحالي
            </Button>
          </div>
          <div ref={mapEl} className="h-[420px] w-full overflow-hidden rounded-md border" />
          <DialogFooter>
            <Button
              type="button"
              onClick={() => {
                if (picked) onChange(buildMapsUrl(picked.lat, picked.lng));
                setOpen(false);
              }}
            >
              اعتماد الموقع
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
