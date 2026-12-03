"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Search, Loader2, MapPin } from "lucide-react";

export interface MapAddressPickerProps {
  coords: { lat: number; lng: number } | null;
  onPickLocation: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [-0.3055, 100.3692]; // Bukittinggi, Sumbar

export const MapAddressPicker: React.FC<MapAddressPickerProps> = ({
  coords,
  onPickLocation,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  const [searchTerm, setSearchTerm] = useState("");
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<
    Array<{ display_name: string; lat: string; lon: string }>
  >([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initCenter: [number, number] = coords
      ? [coords.lat, coords.lng]
      : DEFAULT_CENTER;

    const map = L.map(containerRef.current, {
      center: initCenter,
      zoom: coords ? 16 : 13,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: "tijarah-map-pin",
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#5ea17b;border:3px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker(initCenter, {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      onPickRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([lat, lng]);
      onPickRef.current(lat, lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Pastikan ukuran peta terhitung benar saat di dalam modal
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!coords || !mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([coords.lat, coords.lng]);
    mapRef.current.setView([coords.lat, coords.lng], Math.max(mapRef.current.getZoom(), 15), {
      animate: true,
    });
  }, [coords?.lat, coords?.lng]);

  const handleSearch = async () => {
    const q = searchTerm.trim();
    if (!q) return;
    setSearching(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=id&limit=5`,
        { headers: { "Accept-Language": "id" } }
      );
      if (resp.ok) {
        const list = await resp.json();
        setSuggestions(Array.isArray(list) ? list : []);
      }
    } catch {
      setSuggestions([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSuggestion = (item: { lat: string; lon: string }) => {
    const lat = Number(Number(item.lat).toFixed(6));
    const lng = Number(Number(item.lon).toFixed(6));
    setSuggestions([]);
    onPickLocation(lat, lng);
  };

  return (
    <div className="space-y-2 w-full">
      <div className="relative flex gap-1.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="Cari nama jalan, kelurahan, atau tempat di peta..."
            className="w-full rounded-xl border border-border-subtle bg-surface pl-8 pr-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:border-primary-sage focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearch()}
          disabled={searching}
          className="px-3 py-1.5 rounded-xl border border-border-subtle bg-surface hover:border-primary-sage text-xs font-semibold text-text-primary inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Cari"}
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className="rounded-xl border border-border-subtle bg-surface divide-y divide-border-subtle max-h-36 overflow-y-auto shadow-sm">
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectSuggestion(s)}
              className="w-full text-left px-3 py-2 text-[11px] text-text-primary hover:bg-canvas flex items-start gap-2 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-primary-sage shrink-0 mt-0.5" />
              <span className="line-clamp-2">{s.display_name}</span>
            </button>
          ))}
        </div>
      )}

      <div
        ref={containerRef}
        className="w-full h-52 rounded-xl overflow-hidden border border-border-subtle z-0"
      />
      <p className="text-[11px] text-text-muted">
        Klik pada peta atau geser pin hijau untuk memilih titik lokasi — alamat &amp; kode pos terisi otomatis.
      </p>
    </div>
  );
};

export default MapAddressPicker;
