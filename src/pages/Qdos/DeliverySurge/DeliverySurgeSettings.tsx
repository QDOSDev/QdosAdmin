import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import {
    getDeliverySurgeSettings,
    updateDeliverySurgeSettings,
    getDeliverySurgeStatus,
    getDeliveryRideSurgeStatus,
    previewDeliveryFee,
    getDeliverySurgeAudit,
    getCities,
    getCityById,
    updateCitySurgeOverride,
    getStates,
    setStatePricing,
    DeliverySurgeSettings as SettingsType,
    CitySurgeOverride,
    StatePricing,
} from '../../../services/qdosApi';

const emptyStatePricing: StatePricing = {
    baseDeliveryFee: null,
    baseDeliveryKm: null,
    perKmDeliveryFee: null,
    freeDeliveryAbove: null,
    shopBaseFee: null,
    shopBaseKm: null,
    shopPerKm: null,
};

const emptyOverride: CitySurgeOverride = {
    enabled: null,
    baseDeliveryFee: null,
    baseDeliveryKm: null,
    perKmDeliveryFee: null,
    freeDeliveryAbove: null,
    shopBaseFee: null,
    shopBaseKm: null,
    shopPerKm: null,
    maxMultiplier: null,
    maxAdditionalFee: null,
    minDemandForSurge: null,
};

const emptySettings: SettingsType = {
    enabled: true,
    baseDeliveryFee: 20,
    baseDeliveryKm: 0,
    perKmDeliveryFee: 0,
    freeDeliveryAbove: null,
    rollingWindowMinutes: 15,
    riderFreshnessMinutes: 10,
    updateIntervalSeconds: 120,
    minDemandForSurge: 3,
    maxMultiplier: 2,
    maxAdditionalFee: null,
    thresholds: [
        { ratio: 1, multiplier: 1.0 },
        { ratio: 1.5, multiplier: 1.2 },
        { ratio: 2.5, multiplier: 1.5 },
        { ratio: 4, multiplier: 1.8 },
    ],
    stabilityPeriodMinutes: 5,
    quoteValiditySeconds: 180,
};

// same formula as the backend: base fee for the first baseKm (road km),
// then perKm for each started km after it (before surge)
const feeFor = (base: number, baseKm: number, perKm: number, km: number) => Math.round((base || 0) + Math.max(0, Math.ceil(km - (baseKm || 0))) * (perKm || 0));

// "3 km → ₹36 · 5 km → ₹52 · 8 km → ₹76"
const FeeExamples = ({ base, baseKm, perKm }: { base: number; baseKm: number; perKm: number }) => (
    <p className="text-xs text-gray-500 mt-1">
        Example: {[3, 5, 8].map((km) => `${km} km → ₹${feeFor(base, baseKm, perKm, km)}`).join(' · ')} (before surge / long-distance fee). The rider earns this amount.
    </p>
);

// a nullable number input: blank = inherit global
// what the free-delivery setting means, in plain words
const FreeDeliveryNote = ({ value }: { value?: number | null }) =>
    value ? (
        <span>
            Orders with item total <b>₹{value} or more</b> get free delivery. The rider is still paid the full fee (Qdos covers it); the long-distance fee is still charged. A state or city can set its own below.
        </span>
    ) : (
        <span>Off: customers always pay the delivery fee. Enter an amount (e.g. 199) to give free delivery above it.</span>
    );

const OptNum = ({ label, value, onChange, step, hint }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; step?: string; hint?: string }) => (
    <div className="input-field">
        <label>{label}</label>
        <input
            type="number"
            min={0}
            step={step}
            placeholder={hint || 'Inherit global'}
            className="w-full border border-gray-300 rounded-md"
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
    </div>
);

export default function DeliverySurgeSettings() {
    const [settings, setSettings] = useState<SettingsType>(emptySettings);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [status, setStatus] = useState<any[]>([]);
    const [statusLoading, setStatusLoading] = useState(true);

    const [rideStatus, setRideStatus] = useState<any[]>([]);
    const [rideStatusLoading, setRideStatusLoading] = useState(true);

    const [citySearch, setCitySearch] = useState('');
    const [citySearchResults, setCitySearchResults] = useState<any[]>([]);
    const [citySearching, setCitySearching] = useState(false);
    const [selectedCity, setSelectedCity] = useState<any>(null);
    const [cityOverride, setCityOverride] = useState<CitySurgeOverride>(emptyOverride);
    const [overrideLoading, setOverrideLoading] = useState(false);
    const [overrideSaving, setOverrideSaving] = useState(false);

    const [previewLat, setPreviewLat] = useState('');
    const [previewLng, setPreviewLng] = useState('');
    const [previewKm, setPreviewKm] = useState('');
    const [previewResult, setPreviewResult] = useState<any>(null);
    const [previewLoading, setPreviewLoading] = useState(false);

    const [audit, setAudit] = useState<any[]>([]);
    const [auditLoading, setAuditLoading] = useState(true);

    // ---- state-wide pricing ----
    const [states, setStates] = useState<any[]>([]);
    const [pricingStateId, setPricingStateId] = useState('');
    const [statePricing, setStatePricingForm] = useState<StatePricing>(emptyStatePricing);
    const [statePricingSaving, setStatePricingSaving] = useState(false);

    const fetchStates = async () => {
        try {
            const res = await getStates();
            setStates(res?.data || []);
        } catch {
            // non-critical — the state panel just stays empty
        }
    };

    const pickPricingState = (stateId: string) => {
        setPricingStateId(stateId);
        const s = states.find((x) => x._id === stateId);
        setStatePricingForm({ ...emptyStatePricing, ...(s?.pricing || {}) });
    };

    const handleSaveStatePricing = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!pricingStateId) return;
        setStatePricingSaving(true);
        try {
            const res = await setStatePricing(pricingStateId, statePricing);
            const updated = res?.data;
            if (updated) setStates((prev) => prev.map((s) => (s._id === updated._id ? updated : s)));
            message.success(`Pricing saved for ${updated?.name || 'the state'}.`);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save state pricing.');
        }
        setStatePricingSaving(false);
    };

    const fetchSettings = async () => {
        setLoading(true);
        try {
            const res = await getDeliverySurgeSettings();
            if (res?.data) setSettings(res.data);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch delivery surge settings.');
        }
        setLoading(false);
    };

    const fetchStatus = async () => {
        setStatusLoading(true);
        try {
            const res = await getDeliverySurgeStatus();
            setStatus(res?.data || []);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch live surge status.');
        }
        setStatusLoading(false);
    };

    const fetchAudit = async () => {
        setAuditLoading(true);
        try {
            const res = await getDeliverySurgeAudit({ limit: 10 });
            setAudit(res?.entries || []);
        } catch {
            // non-critical
        }
        setAuditLoading(false);
    };

    const fetchRideStatus = async () => {
        setRideStatusLoading(true);
        try {
            const res = await getDeliveryRideSurgeStatus();
            setRideStatus(res?.data || []);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch live ride surge status.');
        }
        setRideStatusLoading(false);
    };

    useEffect(() => {
        fetchSettings();
        fetchStatus();
        fetchRideStatus();
        fetchAudit();
        fetchStates();
    }, []);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await updateDeliverySurgeSettings(settings);
            if (res?.data) setSettings(res.data);
            message.success('Delivery surge settings saved.');
            fetchAudit();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save settings.');
        }
        setSaving(false);
    };

    const updateThreshold = (index: number, field: 'ratio' | 'multiplier', value: number) => {
        const next = [...settings.thresholds];
        next[index] = { ...next[index], [field]: value };
        setSettings({ ...settings, thresholds: next });
    };

    const addThreshold = () => {
        setSettings({ ...settings, thresholds: [...settings.thresholds, { ratio: 0, multiplier: 1 }] });
    };

    const removeThreshold = (index: number) => {
        setSettings({ ...settings, thresholds: settings.thresholds.filter((_, i) => i !== index) });
    };

    const handlePreview = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!previewLat || !previewLng) return;
        setPreviewLoading(true);
        setPreviewResult(null);
        try {
            const res = await previewDeliveryFee(Number(previewLat), Number(previewLng), previewKm === '' ? null : Number(previewKm));
            setPreviewResult(res?.data || null);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to compute preview.');
        }
        setPreviewLoading(false);
    };

    const handleCitySearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!citySearch.trim()) return;
        setCitySearching(true);
        try {
            const res = await getCities({ q: citySearch.trim(), limit: 20 });
            setCitySearchResults(res?.cities || []);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to search cities.');
        }
        setCitySearching(false);
    };

    const selectCity = async (city: any) => {
        setCitySearchResults([]);
        setCitySearch('');
        setOverrideLoading(true);
        try {
            const res = await getCityById(city._id);
            const fullCity = res?.data || city;
            setSelectedCity(fullCity);
            setCityOverride({ ...emptyOverride, ...(fullCity.surgeOverride || {}) });
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to load city.');
        }
        setOverrideLoading(false);
    };

    const handleSaveOverride = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedCity) return;
        setOverrideSaving(true);
        try {
            const res = await updateCitySurgeOverride(selectedCity._id, cityOverride);
            message.success(`Pricing saved for ${selectedCity.name}.`);
            if (res?.data?.surgeOverride) setCityOverride({ ...emptyOverride, ...res.data.surgeOverride });
            fetchStatus();
            fetchRideStatus();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save override.');
        }
        setOverrideSaving(false);
    };

    const clearOverride = () => setCityOverride(emptyOverride);

    const jumpToOverride = async (cityId: string, cityName: string) => {
        await selectCity({ _id: cityId, name: cityName });
        document.getElementById('city-override-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
        <div className="grid gap-6">
            <div className="panel">
                <h2 className="text-lg font-semibold mb-1">Delivery Pricing (per km) &amp; Surge</h2>
                <p className="text-sm text-gray-500 mb-4">
                    One shared engine for both: a zone's live demand (active orders, or unmatched ride requests) outpacing its available riders drives the multiplier up — multiplied onto the flat delivery fee for food orders, or onto the computed trip fare for cab/parcel rides. Zones come from{' '}
                    <a href="/qdos/locations" className="underline">
                        Locations
                    </a>
                    ; override thresholds/caps per-city there, or below in the live status tables. (Ride Fares&apos; old &quot;Max Surge Multiplier&quot; field is no longer used — this page replaces it for both order types.)
                </p>

                {loading ? (
                    <div className="text-gray-500">Loading...</div>
                ) : (
                    <form className="grid grid-cols-2 gap-4" onSubmit={handleSave}>
                        <div className="input-field flex items-center gap-2 col-span-2">
                            <input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} />
                            <label>Surge pricing enabled globally</label>
                        </div>

                        <div className="col-span-2 rounded-md border border-gray-200 p-4 grid grid-cols-3 gap-4">
                            <div className="col-span-3">
                                <div className="font-medium">Food delivery fee — per km (all cities)</div>
                                <p className="text-xs text-gray-500">
                                    Customer pays this for delivery and the rider earns it. Base fee covers the first km, then ₹ per km after (by road). Surge multiplies it; the long-distance fee
                                    (Platform Settings) is added on top. Set a different rate for one city in <b>City-Specific Overrides</b> below. Shop delivery rates are in Platform Settings → Grocery
                                    delivery (and per city below).
                                </p>
                            </div>
                            <div className="input-field">
                                <label>Base fee (₹)</label>
                                <input
                                    type="number"
                                    min={0}
                                    className="w-full border border-gray-300 rounded-md"
                                    value={settings.baseDeliveryFee}
                                    onChange={(e) => setSettings({ ...settings, baseDeliveryFee: Number(e.target.value) })}
                                />
                            </div>
                            <div className="input-field">
                                <label>Km included in base fee</label>
                                <input
                                    type="number"
                                    min={0}
                                    step="0.5"
                                    className="w-full border border-gray-300 rounded-md"
                                    value={settings.baseDeliveryKm ?? 0}
                                    onChange={(e) => setSettings({ ...settings, baseDeliveryKm: Number(e.target.value) })}
                                />
                            </div>
                            <div className="input-field">
                                <label>₹ per km after that</label>
                                <input
                                    type="number"
                                    min={0}
                                    className="w-full border border-gray-300 rounded-md"
                                    value={settings.perKmDeliveryFee ?? 0}
                                    onChange={(e) => setSettings({ ...settings, perKmDeliveryFee: Number(e.target.value) })}
                                />
                            </div>
                            <div className="col-span-3">
                                <FeeExamples base={settings.baseDeliveryFee} baseKm={settings.baseDeliveryKm ?? 0} perKm={settings.perKmDeliveryFee ?? 0} />
                            </div>
                            <div className="input-field">
                                <label>Free delivery above item total (₹)</label>
                                <input
                                    type="number"
                                    min={0}
                                    placeholder="Off"
                                    className="w-full border border-gray-300 rounded-md"
                                    value={settings.freeDeliveryAbove ?? ''}
                                    onChange={(e) => setSettings({ ...settings, freeDeliveryAbove: e.target.value === '' ? null : Number(e.target.value) })}
                                />
                            </div>
                            <div className="col-span-2 text-xs text-gray-500 self-end pb-2">
                                <FreeDeliveryNote value={settings.freeDeliveryAbove} />
                            </div>
                        </div>

                        <div className="input-field">
                            <label>Max Multiplier</label>
                            <input
                                type="number"
                                min={1}
                                step="0.1"
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.maxMultiplier}
                                onChange={(e) => setSettings({ ...settings, maxMultiplier: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Max Additional Fee (₹, blank = no cap)</label>
                            <input
                                type="number"
                                min={0}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.maxAdditionalFee ?? ''}
                                onChange={(e) => setSettings({ ...settings, maxAdditionalFee: e.target.value === '' ? null : Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Minimum Demand For Surge (active orders)</label>
                            <input
                                type="number"
                                min={0}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.minDemandForSurge}
                                onChange={(e) => setSettings({ ...settings, minDemandForSurge: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Rolling Demand Window (minutes)</label>
                            <input
                                type="number"
                                min={1}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.rollingWindowMinutes}
                                onChange={(e) => setSettings({ ...settings, rollingWindowMinutes: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Rider Location Freshness (minutes)</label>
                            <input
                                type="number"
                                min={1}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.riderFreshnessMinutes}
                                onChange={(e) => setSettings({ ...settings, riderFreshnessMinutes: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Stability Period (minutes, hysteresis)</label>
                            <input
                                type="number"
                                min={0}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.stabilityPeriodMinutes}
                                onChange={(e) => setSettings({ ...settings, stabilityPeriodMinutes: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Quote Validity (seconds)</label>
                            <input
                                type="number"
                                min={30}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.quoteValiditySeconds}
                                onChange={(e) => setSettings({ ...settings, quoteValiditySeconds: Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Recompute Interval (seconds, informational — actual cron is fixed at 2 min)</label>
                            <input
                                type="number"
                                min={30}
                                className="w-full border border-gray-300 rounded-md"
                                value={settings.updateIntervalSeconds}
                                onChange={(e) => setSettings({ ...settings, updateIntervalSeconds: Number(e.target.value) })}
                            />
                        </div>

                        <div className="col-span-2 border-t pt-4">
                            <div className="flex items-center justify-between mb-2">
                                <label className="font-medium">Demand/Supply Ratio Thresholds</label>
                                <button type="button" className="text-xs underline text-blue-600" onClick={addThreshold}>
                                    + Add tier
                                </button>
                            </div>
                            <div className="grid gap-2">
                                {settings.thresholds.map((t, i) => (
                                    <div key={i} className="flex items-center gap-2">
                                        <span className="text-xs text-gray-500 w-20">Ratio ≥</span>
                                        <input
                                            type="number"
                                            step="0.1"
                                            className="w-24 border border-gray-300 rounded-md"
                                            value={t.ratio}
                                            onChange={(e) => updateThreshold(i, 'ratio', Number(e.target.value))}
                                        />
                                        <span className="text-xs text-gray-500">→ multiplier</span>
                                        <input
                                            type="number"
                                            step="0.1"
                                            min={1}
                                            className="w-24 border border-gray-300 rounded-md"
                                            value={t.multiplier}
                                            onChange={(e) => updateThreshold(i, 'multiplier', Number(e.target.value))}
                                        />
                                        <button type="button" className="text-xs text-red-600 underline" onClick={() => removeThreshold(i)}>
                                            Remove
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="col-span-2">
                            <button disabled={saving} className="submit-btn" type="submit">
                                {saving ? 'Wait...' : 'Save Settings'}
                            </button>
                        </div>
                    </form>
                )}
            </div>

            <div className="panel">
                <h2 className="text-lg font-semibold mb-1">State-Wide Pricing</h2>
                <p className="text-sm text-gray-500 mb-4">
                    Per-km delivery rates for a whole state. Order used for every order: <b>city rate → state rate → global rate</b> (above / Platform Settings). Leave a field blank to use the
                    global value. Places outside every city zone use the state of the nearest city. To switch a service off in a state, use{' '}
                    <a href="/qdos/locations" className="underline">
                        Locations
                    </a>
                    .
                </p>

                <div className="input-field max-w-sm mb-4">
                    <label>State</label>
                    <select className="w-full border border-gray-300 rounded-md" value={pricingStateId} onChange={(e) => pickPricingState(e.target.value)}>
                        <option value="">Select a state…</option>
                        {states.map((s: any) => {
                            const has = s.pricing && Object.values(s.pricing).some((v) => v != null);
                            return (
                                <option key={s._id} value={s._id}>
                                    {s.name}
                                    {has ? ' • custom rates' : ''}
                                </option>
                            );
                        })}
                    </select>
                    {states.length === 0 && <p className="text-xs text-gray-400 mt-1">No states yet — add them on Locations.</p>}
                </div>

                {pricingStateId && (
                    <form className="grid gap-4" onSubmit={handleSaveStatePricing}>
                        <div className="rounded-md border border-gray-200 p-4 grid grid-cols-3 gap-4">
                            <div className="col-span-3 font-medium">Food delivery — per km</div>
                            <OptNum label="Base fee (₹)" value={statePricing.baseDeliveryFee} hint={`Global ₹${settings.baseDeliveryFee}`} onChange={(v) => setStatePricingForm({ ...statePricing, baseDeliveryFee: v })} />
                            <OptNum
                                label="Km included in base fee"
                                step="0.5"
                                value={statePricing.baseDeliveryKm}
                                hint={`Global ${settings.baseDeliveryKm ?? 0} km`}
                                onChange={(v) => setStatePricingForm({ ...statePricing, baseDeliveryKm: v })}
                            />
                            <OptNum
                                label="₹ per km after that"
                                value={statePricing.perKmDeliveryFee}
                                hint={`Global ₹${settings.perKmDeliveryFee ?? 0}`}
                                onChange={(v) => setStatePricingForm({ ...statePricing, perKmDeliveryFee: v })}
                            />
                            <OptNum
                                label="Free delivery above (₹)"
                                value={statePricing.freeDeliveryAbove}
                                hint={settings.freeDeliveryAbove ? `Global ₹${settings.freeDeliveryAbove} · 0 = none in this state` : 'Global: off · 0 = none in this state'}
                                onChange={(v) => setStatePricingForm({ ...statePricing, freeDeliveryAbove: v })}
                            />
                            <div className="col-span-3">
                                <FeeExamples
                                    base={statePricing.baseDeliveryFee ?? settings.baseDeliveryFee}
                                    baseKm={statePricing.baseDeliveryKm ?? settings.baseDeliveryKm ?? 0}
                                    perKm={statePricing.perKmDeliveryFee ?? settings.perKmDeliveryFee ?? 0}
                                />
                            </div>
                        </div>
                        <div className="rounded-md border border-gray-200 p-4 grid grid-cols-3 gap-4">
                            <div className="col-span-3 font-medium">Shop (grocery) delivery — per km</div>
                            <OptNum label="Base fee (₹)" value={statePricing.shopBaseFee} onChange={(v) => setStatePricingForm({ ...statePricing, shopBaseFee: v })} />
                            <OptNum label="Km included in base fee" step="0.5" value={statePricing.shopBaseKm} onChange={(v) => setStatePricingForm({ ...statePricing, shopBaseKm: v })} />
                            <OptNum label="₹ per km after that" value={statePricing.shopPerKm} onChange={(v) => setStatePricingForm({ ...statePricing, shopPerKm: v })} />
                            {statePricing.shopBaseFee != null && statePricing.shopBaseKm != null && statePricing.shopPerKm != null && (
                                <div className="col-span-3">
                                    <FeeExamples base={statePricing.shopBaseFee} baseKm={statePricing.shopBaseKm} perKm={statePricing.shopPerKm} />
                                </div>
                            )}
                        </div>
                        <div className="flex gap-3">
                            <button disabled={statePricingSaving} className="submit-btn" type="submit">
                                {statePricingSaving ? 'Wait...' : 'Save State Pricing'}
                            </button>
                            <button type="button" className="text-xs underline text-gray-500" onClick={() => setStatePricingForm(emptyStatePricing)}>
                                Clear all (use global)
                            </button>
                        </div>
                    </form>
                )}
            </div>

            <div className="panel" id="city-override-panel">
                <h2 className="text-lg font-semibold mb-1">City-Specific Overrides</h2>
                <p className="text-sm text-gray-500 mb-4">
                    Set a city&apos;s own per-km delivery rates (food and shop) and surge limits — e.g. a different rate for Himachal cities. Leave a field blank to inherit the global value.
                    Cities come from{' '}
                    <a href="/qdos/locations" className="underline">
                        Locations
                    </a>{' '}
                    (an order uses the city whose zone the restaurant / shop is in). Cab, auto and bike fares per km are set on{' '}
                    <a href="/qdos/ride-fares" className="underline">
                        Ride Fares
                    </a>
                    .
                </p>

                <form className="flex flex-wrap items-end gap-3 mb-4" onSubmit={handleCitySearch}>
                    <div className="input-field flex-1 min-w-[200px]">
                        <label>Find a city</label>
                        <input
                            type="text"
                            placeholder="Search by name..."
                            className="w-full border border-gray-300 rounded-md"
                            value={citySearch}
                            onChange={(e) => setCitySearch(e.target.value)}
                        />
                    </div>
                    <button disabled={citySearching} className="submit-btn" type="submit">
                        {citySearching ? 'Wait...' : 'Search'}
                    </button>
                </form>

                {citySearchResults.length > 0 && (
                    <div className="border border-gray-200 rounded-md mb-4 max-h-48 overflow-y-auto">
                        {citySearchResults.map((c: any) => (
                            <div
                                key={c._id}
                                className="px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer border-b last:border-b-0"
                                onClick={() => selectCity(c)}
                            >
                                {c.name} {c.stateId?.name ? <span className="text-gray-400">({c.stateId.name})</span> : null}
                            </div>
                        ))}
                    </div>
                )}

                {overrideLoading ? (
                    <div className="text-gray-500">Loading city...</div>
                ) : selectedCity ? (
                    <form className="grid grid-cols-2 gap-4 border-t pt-4" onSubmit={handleSaveOverride}>
                        <div className="col-span-2 flex items-center justify-between">
                            <div className="font-medium">
                                Editing: {selectedCity.name} {selectedCity.stateId?.name ? `(${selectedCity.stateId.name})` : ''}
                            </div>
                            <div className="flex gap-3">
                                <button type="button" className="text-xs underline text-gray-500" onClick={clearOverride}>
                                    Reset all to inherit global
                                </button>
                                <button type="button" className="text-xs underline text-red-600" onClick={() => setSelectedCity(null)}>
                                    Close
                                </button>
                            </div>
                        </div>

                        <div className="input-field">
                            <label>Surge Enabled For This City</label>
                            <select
                                className="w-full border border-gray-300 rounded-md"
                                value={cityOverride.enabled === null || cityOverride.enabled === undefined ? '' : String(cityOverride.enabled)}
                                onChange={(e) => setCityOverride({ ...cityOverride, enabled: e.target.value === '' ? null : e.target.value === 'true' })}
                            >
                                <option value="">Inherit global</option>
                                <option value="true">Enabled</option>
                                <option value="false">Disabled</option>
                            </select>
                        </div>

                        <div className="col-span-2 rounded-md border border-gray-200 p-4 grid grid-cols-3 gap-4">
                            <div className="col-span-3">
                                <div className="font-medium">Food delivery in {selectedCity.name} — per km</div>
                                <p className="text-xs text-gray-500">Customer fee = rider earning. Blank = use the global value.</p>
                            </div>
                            <OptNum label="Base fee (₹)" value={cityOverride.baseDeliveryFee} hint={`Global ₹${settings.baseDeliveryFee}`} onChange={(v) => setCityOverride({ ...cityOverride, baseDeliveryFee: v })} />
                            <OptNum
                                label="Km included in base fee"
                                step="0.5"
                                value={cityOverride.baseDeliveryKm}
                                hint={`Global ${settings.baseDeliveryKm ?? 0} km`}
                                onChange={(v) => setCityOverride({ ...cityOverride, baseDeliveryKm: v })}
                            />
                            <OptNum
                                label="₹ per km after that"
                                value={cityOverride.perKmDeliveryFee}
                                hint={`Global ₹${settings.perKmDeliveryFee ?? 0}`}
                                onChange={(v) => setCityOverride({ ...cityOverride, perKmDeliveryFee: v })}
                            />
                            <OptNum
                                label="Free delivery above (₹)"
                                value={cityOverride.freeDeliveryAbove}
                                hint={settings.freeDeliveryAbove ? `Global ₹${settings.freeDeliveryAbove} · 0 = none in this city` : 'Global: off · 0 = none in this city'}
                                onChange={(v) => setCityOverride({ ...cityOverride, freeDeliveryAbove: v })}
                            />
                            <div className="col-span-3">
                                <FeeExamples
                                    base={cityOverride.baseDeliveryFee ?? settings.baseDeliveryFee}
                                    baseKm={cityOverride.baseDeliveryKm ?? settings.baseDeliveryKm ?? 0}
                                    perKm={cityOverride.perKmDeliveryFee ?? settings.perKmDeliveryFee ?? 0}
                                />
                            </div>
                        </div>

                        <div className="col-span-2 rounded-md border border-gray-200 p-4 grid grid-cols-3 gap-4">
                            <div className="col-span-3">
                                <div className="font-medium">Shop (grocery) delivery in {selectedCity.name} — per km</div>
                                <p className="text-xs text-gray-500">Customer fee = rider earning. Blank = use the global Grocery delivery values from Platform Settings.</p>
                            </div>
                            <OptNum label="Base fee (₹)" value={cityOverride.shopBaseFee} onChange={(v) => setCityOverride({ ...cityOverride, shopBaseFee: v })} />
                            <OptNum label="Km included in base fee" step="0.5" value={cityOverride.shopBaseKm} onChange={(v) => setCityOverride({ ...cityOverride, shopBaseKm: v })} />
                            <OptNum label="₹ per km after that" value={cityOverride.shopPerKm} onChange={(v) => setCityOverride({ ...cityOverride, shopPerKm: v })} />
                            {cityOverride.shopBaseFee != null && cityOverride.shopBaseKm != null && cityOverride.shopPerKm != null && (
                                <div className="col-span-3">
                                    <FeeExamples base={cityOverride.shopBaseFee} baseKm={cityOverride.shopBaseKm} perKm={cityOverride.shopPerKm} />
                                </div>
                            )}
                        </div>

                        <div className="col-span-2 font-medium">Surge in {selectedCity.name}</div>

                        <div className="input-field">
                            <label>Max Multiplier (blank = inherit)</label>
                            <input
                                type="number"
                                min={1}
                                step="0.1"
                                className="w-full border border-gray-300 rounded-md"
                                value={cityOverride.maxMultiplier ?? ''}
                                onChange={(e) => setCityOverride({ ...cityOverride, maxMultiplier: e.target.value === '' ? null : Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Max Additional Fee (₹, blank = inherit)</label>
                            <input
                                type="number"
                                min={0}
                                className="w-full border border-gray-300 rounded-md"
                                value={cityOverride.maxAdditionalFee ?? ''}
                                onChange={(e) => setCityOverride({ ...cityOverride, maxAdditionalFee: e.target.value === '' ? null : Number(e.target.value) })}
                            />
                        </div>

                        <div className="input-field">
                            <label>Minimum Demand For Surge (blank = inherit)</label>
                            <input
                                type="number"
                                min={0}
                                className="w-full border border-gray-300 rounded-md"
                                value={cityOverride.minDemandForSurge ?? ''}
                                onChange={(e) => setCityOverride({ ...cityOverride, minDemandForSurge: e.target.value === '' ? null : Number(e.target.value) })}
                            />
                        </div>

                        <div className="col-span-2">
                            <button disabled={overrideSaving} className="submit-btn" type="submit">
                                {overrideSaving ? 'Wait...' : 'Save Override'}
                            </button>
                        </div>
                    </form>
                ) : (
                    <div className="text-sm text-gray-400">Search for a city above to view or edit its override.</div>
                )}
            </div>

            <div className="panel">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold">Live Zone Status — Delivery</h2>
                    <button className="text-xs underline text-blue-600" onClick={fetchStatus}>
                        Refresh
                    </button>
                </div>
                <div className="table-wrapper overflow-x-auto">
                    <table className="data-table w-full">
                        <thead>
                            <tr className="border-b bg-gray-50">
                                <th className="px-4 py-3 text-left">Zone</th>
                                <th className="px-4 py-3 text-left">Enabled</th>
                                <th className="px-4 py-3 text-left">Demand</th>
                                <th className="px-4 py-3 text-left">Riders</th>
                                <th className="px-4 py-3 text-left">Ratio</th>
                                <th className="px-4 py-3 text-left">Raw Multiplier</th>
                                <th className="px-4 py-3 text-left">Served Multiplier</th>
                                <th className="px-4 py-3 text-left">Last Computed</th>
                                <th className="px-4 py-3 text-left">Override</th>
                            </tr>
                        </thead>
                        <tbody>
                            {statusLoading ? (
                                <tr>
                                    <td className="px-4 py-3" colSpan={9}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ) : status.length === 0 ? (
                                <tr>
                                    <td className="px-4 py-6 text-center text-gray-400 text-sm" colSpan={9}>
                                        No active zones — add one on the Locations page.
                                    </td>
                                </tr>
                            ) : (
                                status.map((s: any) => (
                                    <tr key={s.cityId} className="border-b last:border-b-0">
                                        <td className="px-4 py-3 font-medium">{s.cityName}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${s.enabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                                                {s.enabled ? 'Yes' : 'No'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3">{s.demand ?? '-'}</td>
                                        <td className="px-4 py-3">{s.supply ?? '-'}</td>
                                        <td className="px-4 py-3">{s.ratio != null ? s.ratio.toFixed(2) : '-'}</td>
                                        <td className="px-4 py-3">{s.rawMultiplier != null ? `${s.rawMultiplier}x` : '-'}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${s.servedMultiplier > 1 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600'}`}>
                                                {s.servedMultiplier}x
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-gray-500">{s.lastComputedAt ? new Date(s.lastComputedAt).toLocaleTimeString() : 'never'}</td>
                                        <td className="px-4 py-3">
                                            <button type="button" className="text-xs underline text-blue-600" onClick={() => jumpToOverride(s.cityId, s.cityName)}>
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="panel">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold">Live Pool Status — Cab &amp; Parcel Rides</h2>
                    <button className="text-xs underline text-blue-600" onClick={fetchRideStatus}>
                        Refresh
                    </button>
                </div>
                <p className="text-xs text-gray-500 mb-3">One row per zone × vehicle type × booking type — cab and parcel draw from separate rider pools even for the same vehicle.</p>
                <div className="table-wrapper overflow-x-auto">
                    <table className="data-table w-full">
                        <thead>
                            <tr className="border-b bg-gray-50">
                                <th className="px-4 py-3 text-left">Zone</th>
                                <th className="px-4 py-3 text-left">Vehicle</th>
                                <th className="px-4 py-3 text-left">Booking</th>
                                <th className="px-4 py-3 text-left">Demand</th>
                                <th className="px-4 py-3 text-left">Riders</th>
                                <th className="px-4 py-3 text-left">Ratio</th>
                                <th className="px-4 py-3 text-left">Raw Multiplier</th>
                                <th className="px-4 py-3 text-left">Served Multiplier</th>
                                <th className="px-4 py-3 text-left">Last Computed</th>
                                <th className="px-4 py-3 text-left">Override</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rideStatusLoading ? (
                                <tr>
                                    <td className="px-4 py-3" colSpan={10}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ) : rideStatus.length === 0 ? (
                                <tr>
                                    <td className="px-4 py-6 text-center text-gray-400 text-sm" colSpan={10}>
                                        No pools computed yet — these fill in as rides get booked or the next 2-minute recompute runs.
                                    </td>
                                </tr>
                            ) : (
                                rideStatus.map((s: any, i: number) => (
                                    <tr key={`${s.cityId}-${s.vehicleType}-${s.bookingType}-${i}`} className="border-b last:border-b-0">
                                        <td className="px-4 py-3 font-medium">{s.cityName}</td>
                                        <td className="px-4 py-3">{s.vehicleType}</td>
                                        <td className="px-4 py-3">{s.bookingType}</td>
                                        <td className="px-4 py-3">{s.demand ?? '-'}</td>
                                        <td className="px-4 py-3">{s.supply ?? '-'}</td>
                                        <td className="px-4 py-3">{s.ratio != null ? s.ratio.toFixed(2) : '-'}</td>
                                        <td className="px-4 py-3">{s.rawMultiplier != null ? `${s.rawMultiplier}x` : '-'}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${s.servedMultiplier > 1 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600'}`}>
                                                {s.servedMultiplier}x
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-gray-500">{s.lastComputedAt ? new Date(s.lastComputedAt).toLocaleTimeString() : 'never'}</td>
                                        <td className="px-4 py-3">
                                            <button type="button" className="text-xs underline text-blue-600" onClick={() => jumpToOverride(s.cityId, s.cityName)}>
                                                Edit
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="panel">
                <h2 className="text-lg font-semibold mb-4">Preview Fee For A Test Location</h2>
                <form className="flex flex-wrap items-end gap-3" onSubmit={handlePreview}>
                    <div className="input-field">
                        <label>Latitude</label>
                        <input type="number" step="any" className="border border-gray-300 rounded-md" value={previewLat} onChange={(e) => setPreviewLat(e.target.value)} />
                    </div>
                    <div className="input-field">
                        <label>Longitude</label>
                        <input type="number" step="any" className="border border-gray-300 rounded-md" value={previewLng} onChange={(e) => setPreviewLng(e.target.value)} />
                    </div>
                    <div className="input-field">
                        <label>Delivery distance (km, optional)</label>
                        <input type="number" min={0} step="0.1" className="border border-gray-300 rounded-md" value={previewKm} onChange={(e) => setPreviewKm(e.target.value)} />
                    </div>
                    <button disabled={previewLoading} className="submit-btn" type="submit">
                        {previewLoading ? 'Wait...' : 'Preview'}
                    </button>
                </form>

                {previewResult && (
                    <div className="mt-4 rounded-md border border-gray-200 p-3 text-sm grid gap-1">
                        <div>
                            Zone: <span className="font-medium">{previewResult.matchedZone ? previewResult.cityName : 'No zone matched — flat default fee'}</span>
                        </div>
                        <div className="text-gray-500">
                            Rate: ₹{previewResult.baseDeliveryFee} for the first {previewResult.baseDeliveryKm} km + ₹{previewResult.perKmDeliveryFee}/km
                            {previewResult.distanceKm != null ? ` · distance ${previewResult.distanceKm} km` : ' · no distance given (base fee only)'}
                        </div>
                        <div>Normal Delivery Fee: ₹{previewResult.normalDeliveryFee}</div>
                        <div>Surge Multiplier: {previewResult.surgeMultiplier}x</div>
                        <div className="font-medium">Surge-Adjusted Delivery Fee: ₹{previewResult.surgeAdjustedDeliveryFee}</div>
                    </div>
                )}
            </div>

            <div className="panel">
                <h2 className="text-lg font-semibold mb-4">Recent Configuration Changes</h2>
                <div className="table-wrapper overflow-x-auto">
                    <table className="data-table w-full">
                        <thead>
                            <tr className="border-b bg-gray-50">
                                <th className="px-4 py-3 text-left">When</th>
                                <th className="px-4 py-3 text-left">Scope</th>
                                <th className="px-4 py-3 text-left">Changed By</th>
                                <th className="px-4 py-3 text-left">Changes</th>
                            </tr>
                        </thead>
                        <tbody>
                            {auditLoading ? (
                                <tr>
                                    <td className="px-4 py-3" colSpan={4}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ) : audit.length === 0 ? (
                                <tr>
                                    <td className="px-4 py-6 text-center text-gray-400 text-sm" colSpan={4}>
                                        No changes yet.
                                    </td>
                                </tr>
                            ) : (
                                audit.map((a: any) => (
                                    <tr key={a._id} className="border-b last:border-b-0">
                                        <td className="px-4 py-3 text-xs text-gray-500">{new Date(a.createdAt).toLocaleString()}</td>
                                        <td className="px-4 py-3">{a.scope === 'CITY' ? `City: ${a.cityId?.name || a.cityId}` : 'Global'}</td>
                                        <td className="px-4 py-3">{a.changedBy?.name || a.changedBy?.phone || '-'}</td>
                                        <td className="px-4 py-3 text-xs">
                                            {Object.entries(a.changes || {}).map(([field, diff]: any) => (
                                                <div key={field}>
                                                    <span className="font-medium">{field}</span>: {JSON.stringify(diff.from)} → {JSON.stringify(diff.to)}
                                                </div>
                                            ))}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
