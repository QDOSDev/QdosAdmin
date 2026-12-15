import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, ScaleControl, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geocodeSearch, geocodeReverse, GeocodeResult } from '../services/qdosApi';

// ─────────────────────────── markers ───────────────────────────

export type PinKind = 'restaurant' | 'shop' | 'home' | 'work' | 'other';

const PIN_STYLE: Record<PinKind, { color: string; label: string; glyph: string }> = {
    // glyphs are 24x24 stroke icons (lucide-style), drawn white inside the pin head
    restaurant: {
        color: '#E2AD17',
        label: 'Restaurant',
        glyph: '<path d="M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 2c-1.7 1.3-3 3.6-3 6.5S15 13 17 13v9"/>',
    },
    shop: {
        color: '#16A34A',
        label: 'Shop',
        glyph: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    },
    home: {
        color: '#2563EB',
        label: 'Home',
        glyph: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    },
    work: {
        color: '#7C3AED',
        label: 'Work',
        glyph: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    },
    other: {
        color: '#DC2626',
        label: 'Location',
        glyph: '<circle cx="12" cy="10" r="3"/><path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z"/>',
    },
};

// teardrop pin with a white icon, a soft ground shadow, and (while editing)
// a pulsing ring so it's obvious the pin can be dragged
const iconCache = new Map<string, L.DivIcon>();
const pinIcon = (kind: PinKind, editable: boolean) => {
    const key = `${kind}-${editable}`;
    const cached = iconCache.get(key);
    if (cached) return cached;
    const { color, glyph } = PIN_STYLE[kind];
    const icon = L.divIcon({
        className: 'qdos-pin',
        iconSize: [40, 52],
        iconAnchor: [20, 50],
        popupAnchor: [0, -46],
        html: `
            <div class="qdos-pin__wrap${editable ? ' qdos-pin__wrap--edit' : ''}" style="--pin:${color}">
                <span class="qdos-pin__pulse"></span>
                <svg class="qdos-pin__body" viewBox="0 0 40 52" width="40" height="52" aria-hidden="true">
                    <path d="M20 1C9.5 1 1 9.4 1 19.8 1 33.6 20 51 20 51s19-17.4 19-31.2C39 9.4 30.5 1 20 1z" fill="${color}" stroke="#fff" stroke-width="2"/>
                    <circle cx="20" cy="19.5" r="12" fill="rgba(255,255,255,.18)"/>
                    <g transform="translate(10.5 10) scale(.8)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
                </svg>
                <span class="qdos-pin__shadow"></span>
            </div>`,
    });
    iconCache.set(key, icon);
    return icon;
};

// injected once — keeps the component self-contained (no global CSS edit)
const STYLE_ID = 'qdos-location-map-styles';
const injectStyles = () => {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = `
        .qdos-pin { background: none; border: none; }
        .qdos-pin__wrap { position: relative; width: 40px; height: 52px; }
        .qdos-pin__body { position: relative; z-index: 2; filter: drop-shadow(0 3px 4px rgba(0,0,0,.28)); transition: transform .15s ease; transform-origin: 20px 50px; }
        .qdos-pin__wrap--edit { cursor: grab; }
        .qdos-pin__wrap--edit:hover .qdos-pin__body { transform: translateY(-3px) scale(1.06); }
        .leaflet-dragging .qdos-pin__body { transform: translateY(-8px) scale(1.08); }
        .qdos-pin__shadow { position: absolute; left: 50%; bottom: 0; width: 16px; height: 6px; margin-left: -8px; border-radius: 50%; background: rgba(0,0,0,.25); filter: blur(1px); z-index: 1; }
        .qdos-pin__pulse { display: none; position: absolute; left: 50%; bottom: -6px; width: 34px; height: 14px; margin-left: -17px; border-radius: 50%; border: 2px solid var(--pin); opacity: 0; z-index: 0; }
        .qdos-pin__wrap--edit .qdos-pin__pulse { display: block; animation: qdos-pin-pulse 1.8s ease-out infinite; }
        @keyframes qdos-pin-pulse { 0% { transform: scale(.4); opacity: .9; } 100% { transform: scale(1.9); opacity: 0; } }
        .qdos-map .leaflet-popup-content-wrapper { border-radius: 10px; box-shadow: 0 6px 20px rgba(0,0,0,.15); }
        .qdos-map .leaflet-popup-content { margin: 10px 14px; font-size: 13px; line-height: 1.4; }
        .qdos-map .leaflet-control-attribution { font-size: 10px; }
        .qdos-map__btn { display: flex; align-items: center; gap: 6px; background: #fff; border: 1px solid rgba(0,0,0,.15); border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 500; color: #374151; box-shadow: 0 1px 4px rgba(0,0,0,.12); cursor: pointer; }
        .qdos-map__btn:hover { background: #F9FAFB; }
        .qdos-map__btn--active { background: #1F2937; color: #fff; border-color: #1F2937; }
        .qdos-map__btn--active:hover { background: #111827; }
    `;
    document.head.appendChild(el);
};

// ─────────────────────────── base maps ───────────────────────────

// No API key needed for any of these. (CARTO's basemaps now return an
// "API KEY REQUIRED" watermark tile, so they're not used.)
const BASE_LAYERS = {
    // OpenStreetMap standard — same tiles the Riders live map uses
    map: {
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
    },
    // Esri World Imagery — to check the actual building/entrance
    satellite: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
        maxZoom: 19,
    },
} as const;

// road/place names drawn over the satellite imagery (hybrid view)
const SATELLITE_LABELS_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

type BaseLayer = keyof typeof BASE_LAYERS;

// ─────────────────────────── helpers ───────────────────────────

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

const toNum = (v: string | number | null | undefined) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const round6 = (n: number) => Number(n.toFixed(6));

// The map is created while the modal is still animating open, so Leaflet
// first measures a wrong (scaled/zero) size: tiles load in the wrong place
// and the scale bar shows nonsense like "1000 km". Re-measure whenever the
// map's box actually changes size, then refresh the scale bar.
function KeepSized() {
    const map = useMap();
    useEffect(() => {
        const container = map.getContainer();
        const refresh = () => {
            map.invalidateSize({ animate: false });
            map.fire('moveend'); // ScaleControl only redraws on moveend
        };
        const ro = new ResizeObserver(refresh);
        ro.observe(container);
        // modal open animation is a CSS transform, which ResizeObserver
        // doesn't see — also re-measure once it has finished
        const timers = [150, 400, 800].map((ms) => setTimeout(refresh, ms));
        return () => {
            ro.disconnect();
            timers.forEach(clearTimeout);
        };
    }, [map]);
    return null;
}

// keeps the map centred on the pin when lat/lng change from outside (typed in
// the inputs, or a search result)
function Recenter({ pos }: { pos: [number, number] | null }) {
    const map = useMap();
    useEffect(() => {
        if (!pos) return;
        const t = setTimeout(() => {
            map.invalidateSize({ animate: false });
            map.setView(pos, Math.max(map.getZoom(), 16), { animate: false });
            map.fire('moveend');
        }, 150);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, pos?.[0], pos?.[1]]);
    return null;
}

function ClickToPlace({ onPick }: { onPick: (lat: number, lng: number) => void }) {
    useMapEvents({
        click: (e) => onPick(round6(e.latlng.lat), round6(e.latlng.lng)),
    });
    return null;
}

// floating buttons over the map (top-right): Map/Satellite + re-center
function MapButtons({ layer, setLayer, pos }: { layer: BaseLayer; setLayer: (l: BaseLayer) => void; pos: [number, number] | null }) {
    const map = useMap();
    const ref = useRef<HTMLDivElement>(null);
    // clicks on the buttons must not reach the map (that would move the pin)
    useEffect(() => {
        if (ref.current) {
            L.DomEvent.disableClickPropagation(ref.current);
            L.DomEvent.disableScrollPropagation(ref.current);
        }
    }, []);
    return (
        <div ref={ref} className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-2">
            <div className="flex">
                {(['map', 'satellite'] as BaseLayer[]).map((l, i) => (
                    <button
                        type="button"
                        key={l}
                        className={`qdos-map__btn ${layer === l ? 'qdos-map__btn--active' : ''}`}
                        style={i === 0 ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 } : { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, marginLeft: -1 }}
                        onClick={() => setLayer(l)}
                    >
                        {l === 'map' ? 'Map' : 'Satellite'}
                    </button>
                ))}
            </div>
            {pos && (
                <button type="button" className="qdos-map__btn" title="Center on pin" onClick={() => map.flyTo(pos, Math.max(map.getZoom(), 17), { duration: 0.6 })}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                        <circle cx="12" cy="12" r="8" />
                    </svg>
                    Re-center
                </button>
            )}
        </div>
    );
}

// ─────────────────────────── component ───────────────────────────

type Props = {
    lat: string | number | null | undefined;
    lng: string | number | null | undefined;
    // pass onChange to make the map editable: search, click anywhere or drag the pin
    onChange?: (lat: number, lng: number) => void;
    // pass onAddress to let the admin fill the address field from a search
    // result or from the address under the pin
    onAddress?: (address: string) => void;
    // pin style + popup content
    kind?: PinKind;
    title?: string;
    address?: string;
    height?: number;
};

// Shows a location pin; editable when onChange is given. Coordinates in and
// out are plain lat/lng — callers convert to/from the backend's [lng, lat].
export default function LocationMap({ lat, lng, onChange, onAddress, kind = 'other', title, address, height = 280 }: Props) {
    injectStyles();

    const latN = toNum(lat);
    const lngN = toNum(lng);
    const pos = useMemo<[number, number] | null>(() => (latN !== null && lngN !== null && !(latN === 0 && lngN === 0) ? [latN, lngN] : null), [latN, lngN]);
    const editable = !!onChange;
    const icon = useMemo(() => pinIcon(kind, editable), [kind, editable]);

    const [layer, setLayer] = useState<BaseLayer>('map');
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<GeocodeResult[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [suggested, setSuggested] = useState<string | null>(null);
    const [lookingUp, setLookingUp] = useState(false);
    const lookupId = useRef(0);

    // admin moved the pin — look up the address there and offer it (never
    // overwrite what they typed without asking)
    const movePin = async (la: number, ln: number) => {
        onChange?.(la, ln);
        setSuggested(null);
        if (!onAddress) return;
        const id = ++lookupId.current;
        setLookingUp(true);
        try {
            const r = await geocodeReverse(la, ln);
            if (id === lookupId.current && r?.address) setSuggested(r.address);
        } catch {
            // lookup is a convenience; the pin itself is already set
        }
        if (id === lookupId.current) setLookingUp(false);
    };

    const runSearch = async () => {
        const q = query.trim();
        if (q.length < 3) {
            setSearchError('Type at least 3 characters');
            return;
        }
        setSearching(true);
        setSearchError('');
        try {
            const r = await geocodeSearch(q);
            setResults(r);
            if (!r.length) setSearchError('No places found — try adding the area or city');
        } catch (error: any) {
            setResults([]);
            setSearchError(error?.response?.data?.message || 'Search failed');
        }
        setSearching(false);
    };

    const pickResult = (r: GeocodeResult) => {
        onChange?.(round6(r.lat), round6(r.lng));
        onAddress?.(r.address);
        setResults([]);
        setSuggested(null);
        setQuery('');
    };

    if (!pos && !editable) {
        return (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-sm text-gray-500">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="10" r="3" />
                    <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z" />
                </svg>
                No location on file.
            </div>
        );
    }

    const base = BASE_LAYERS[layer];

    return (
        <div>
            {editable && (
                <div className="relative mb-2">
                    {/* a div, not a <form>: this sits inside the edit modal's form */}
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <circle cx="11" cy="11" r="7" />
                                <path d="m20 20-3.5-3.5" />
                            </svg>
                            <input
                                className="w-full border border-gray-300 rounded-md pl-9 pr-3 py-2 text-sm"
                                placeholder="Search address, area or landmark"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        runSearch();
                                    }
                                    if (e.key === 'Escape') setResults([]);
                                }}
                            />
                        </div>
                        <button type="button" className="submit-btn whitespace-nowrap" onClick={runSearch} disabled={searching}>
                            {searching ? 'Searching…' : 'Search'}
                        </button>
                    </div>
                    {searchError && <div className="text-xs text-red-500 mt-1">{searchError}</div>}
                    {results.length > 0 && (
                        <div className="absolute z-[1100] left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-64 overflow-auto">
                            {results.map((r, i) => (
                                <button type="button" key={i} className="flex w-full items-start gap-2 text-left px-3 py-2.5 text-sm hover:bg-gray-50 border-b last:border-b-0" onClick={() => pickResult(r)}>
                                    <svg className="mt-0.5 shrink-0 text-gray-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="10" r="3" />
                                        <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z" />
                                    </svg>
                                    <span>
                                        <span className="text-gray-800">{r.address}</span>
                                        {r.city && <span className="block text-xs text-gray-400">{r.city}</span>}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            <div className="qdos-map relative rounded-xl overflow-hidden border border-gray-200 shadow-sm" style={{ height }}>
                <MapContainer center={pos || INDIA_CENTER} zoom={pos ? 16 : 5} maxZoom={19} style={{ height: '100%', width: '100%' }}>
                    <TileLayer key={layer} url={base.url} attribution={base.attribution} maxZoom={base.maxZoom} />
                    {layer === 'satellite' && <TileLayer key="sat-labels" url={SATELLITE_LABELS_URL} maxZoom={19} />}
                    <ScaleControl position="bottomleft" imperial={false} />
                    <KeepSized />
                    <Recenter pos={pos} />
                    <MapButtons layer={layer} setLayer={setLayer} pos={pos} />
                    {editable && <ClickToPlace onPick={movePin} />}
                    {pos && (
                        <Marker
                            position={pos}
                            icon={icon}
                            draggable={editable}
                            eventHandlers={
                                editable
                                    ? {
                                          dragend: (e) => {
                                              const p = (e.target as L.Marker).getLatLng();
                                              movePin(round6(p.lat), round6(p.lng));
                                          },
                                      }
                                    : undefined
                            }
                        >
                            {(title || address) && (
                                <Popup>
                                    <div className="flex items-center gap-1.5 mb-0.5">
                                        <span className="inline-block h-2 w-2 rounded-full" style={{ background: PIN_STYLE[kind].color }} />
                                        <span className="text-[11px] uppercase tracking-wide text-gray-400">{PIN_STYLE[kind].label}</span>
                                    </div>
                                    {title && <div className="font-semibold text-gray-800">{title}</div>}
                                    {address && <div className="text-gray-600">{address}</div>}
                                </Popup>
                            )}
                        </Marker>
                    )}
                </MapContainer>

                {editable && !pos && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[1000] flex justify-center">
                        <span className="rounded-full bg-gray-900/80 px-3 py-1.5 text-xs text-white shadow">Search above, or click on the map to drop the pin</span>
                    </div>
                )}
            </div>

            {(lookingUp || suggested) && onAddress && (
                <div className="flex flex-wrap items-center gap-2 mt-2 text-xs rounded-lg bg-blue-50 border border-blue-100 px-3 py-2">
                    {lookingUp ? (
                        <span className="text-gray-500">Finding the address at this pin…</span>
                    ) : (
                        <>
                            <span className="text-gray-500">Address at pin:</span>
                            <span className="text-gray-800 flex-1 min-w-[200px]">{suggested}</span>
                            <button
                                type="button"
                                className="rounded-md bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-700"
                                onClick={() => {
                                    onAddress(suggested as string);
                                    setSuggested(null);
                                }}
                            >
                                Use this address
                            </button>
                            <button type="button" className="text-gray-500 underline" onClick={() => setSuggested(null)}>
                                Dismiss
                            </button>
                        </>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-xs text-gray-500">
                <span>
                    {editable ? 'Drag the pin or click the map to fine-tune the exact entrance.' : ''}
                    {pos && <span className={editable ? 'ml-2 text-gray-400' : 'text-gray-400'}>{`${pos[0].toFixed(6)}, ${pos[1].toFixed(6)}`}</span>}
                </span>
                {pos && (
                    <a className="inline-flex items-center gap-1 text-blue-600 hover:underline" href={`https://www.google.com/maps?q=${pos[0]},${pos[1]}`} target="_blank" rel="noreferrer">
                        Open in Google Maps
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M7 17 17 7M8 7h9v9" />
                        </svg>
                    </a>
                )}
            </div>
        </div>
    );
}
