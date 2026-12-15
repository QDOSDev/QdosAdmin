import React, { useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getPlatformSettings, updatePlatformSettings } from '../../../services/qdosApi';

// ─────────────────────────────────────────────────────────────────────────────
// Platform Settings — grouped by service into tabs, one card per setting:
//   Taxes & payments │ Food delivery │ Grocery delivery │ Riders
// Every tab is part of one form with one Save bar (the API saves all at once).
// ─────────────────────────────────────────────────────────────────────────────

type TabKey = 'payments' | 'food' | 'grocery' | 'riders';
type RadiusKey = 'restaurantRadiusKm' | 'shopRadiusKm' | 'rideRiderSearchRadiusKm' | 'deliveryRiderSearchRadiusKm';
type LongDistValue = { normalKm: string; flat: string; perKm: string };
type TimeCheck = { enabled: boolean; maxMinutes: string; prepMinutes: string; tooFar: 'hide' | 'show' };
type GroceryFees = { base: string; baseKm: string; perKm: string; handling: string };

type FormState = {
    gst: string;
    onlineFee: string;
    grocery: GroceryFees;
    radius: Record<RadiusKey, string>;
    longDist: LongDistValue;
    shopLongDist: LongDistValue;
    timeCheck: TimeCheck;
};

const RADIUS_META: Record<RadiusKey, { tab: TabKey; title: string; help: string; min: number; max: number; def: number; presets: number[] }> = {
    restaurantRadiusKm: {
        tab: 'food',
        title: 'Restaurants visible within',
        help: 'Max road distance from the customer. Further restaurants are not shown and checkout refuses the address.',
        min: 0.5,
        max: 200,
        def: 20,
        presets: [5, 10, 12, 15, 20],
    },
    shopRadiusKm: {
        tab: 'grocery',
        title: 'Shops visible within',
        help: 'Max road distance from the customer — shop list, search, "we deliver here" and the cart.',
        min: 0.5,
        max: 200,
        def: 10,
        presets: [3, 5, 10, 15],
    },
    rideRiderSearchRadiusKm: {
        tab: 'riders',
        title: 'Bike / auto / cab riders searched within',
        help: 'When a customer books a ride or parcel, only riders this close to the pickup point get the request.',
        min: 0.5,
        max: 100,
        def: 5,
        presets: [3, 5, 8, 10],
    },
    deliveryRiderSearchRadiusKm: {
        tab: 'riders',
        title: 'Delivery riders searched within',
        help: 'Food and shop orders are offered only to riders this close to the restaurant / shop. 0 = no limit (every online rider).',
        min: 0,
        max: 100,
        def: 10,
        presets: [0, 5, 10, 15],
    },
};
const RADIUS_KEYS = Object.keys(RADIUS_META) as RadiusKey[];

const TABS: { key: TabKey; label: string; desc: string }[] = [
    { key: 'payments', label: 'Taxes & payments', desc: 'GST and online payment fee' },
    { key: 'food', label: 'Food delivery', desc: 'Restaurants: distance, extra fee, delivery time' },
    { key: 'grocery', label: 'Grocery delivery', desc: 'Shops: fees, distance, extra fee' },
    { key: 'riders', label: 'Riders', desc: 'Who gets ride and order requests' },
];

const DEFAULT_FORM: FormState = {
    gst: '18',
    onlineFee: '2',
    grocery: { base: '25', baseKm: '2', perKm: '5', handling: '5' },
    radius: { restaurantRadiusKm: '20', shopRadiusKm: '10', rideRiderSearchRadiusKm: '5', deliveryRiderSearchRadiusKm: '10' },
    longDist: { normalKm: '7', flat: '10', perKm: '8' },
    shopLongDist: { normalKm: '5', flat: '10', perKm: '8' },
    timeCheck: { enabled: true, maxMinutes: '45', prepMinutes: '15', tooFar: 'hide' },
};

const formFromApi = (d: any): FormState => ({
    gst: String(d.gstPercentage ?? 18),
    onlineFee: String(d.onlinePaymentFeePercentage ?? 2),
    grocery: {
        base: String(d.groceryDeliveryBaseFee ?? 25),
        baseKm: String(d.groceryDeliveryBaseKm ?? 2),
        perKm: String(d.groceryDeliveryPerKm ?? 5),
        handling: String(d.groceryHandlingFee ?? 5),
    },
    radius: Object.fromEntries(RADIUS_KEYS.map((k) => [k, String(d[k] ?? RADIUS_META[k].def)])) as Record<RadiusKey, string>,
    longDist: { normalKm: String(d.normalDeliveryKm ?? 7), flat: String(d.longDistanceFlatFee ?? 10), perKm: String(d.longDistancePerKm ?? 8) },
    shopLongDist: { normalKm: String(d.shopNormalDeliveryKm ?? 5), flat: String(d.shopLongDistanceFlatFee ?? 10), perKm: String(d.shopLongDistancePerKm ?? 8) },
    timeCheck: {
        enabled: d.deliveryTimeCheckEnabled ?? true,
        maxMinutes: String(d.maxDeliveryMinutes ?? 45),
        prepMinutes: String(d.foodPrepMinutes ?? 15),
        tooFar: d.tooFarDisplay === 'show' ? 'show' : 'hide',
    },
});

// ── validation (the browser can't check inputs on a hidden tab, so we do) ──
const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
const inRange = (v: string, min: number, max: number) => Number.isFinite(num(v)) && num(v) >= min && num(v) <= max;
const isWhole = (v: string) => Number.isInteger(num(v));

type FieldErrors = Record<string, string>;
const validate = (f: FormState): FieldErrors => {
    const e: FieldErrors = {};
    if (!inRange(f.gst, 0, 100)) e.gst = 'Enter 0–100%.';
    if (!inRange(f.onlineFee, 0, 100)) e.onlineFee = 'Enter 0–100%.';
    (['base', 'baseKm', 'perKm', 'handling'] as const).forEach((k) => {
        if (!inRange(f.grocery[k], 0, 10000)) e[`grocery.${k}`] = 'Enter 0 or more.';
    });
    RADIUS_KEYS.forEach((k) => {
        const m = RADIUS_META[k];
        if (!inRange(f.radius[k], m.min, m.max)) e[`radius.${k}`] = `Enter ${m.min}–${m.max} km.`;
    });
    const ld = (v: LongDistValue, maxKey: RadiusKey, prefix: string) => {
        if (!inRange(v.normalKm, 0.5, 100)) e[`${prefix}.normalKm`] = 'Enter 0.5–100 km.';
        else if (num(v.normalKm) >= num(f.radius[maxKey])) e[`${prefix}.normalKm`] = `Must be less than the max distance (${f.radius[maxKey]} km).`;
        if (!inRange(v.flat, 0, 10000)) e[`${prefix}.flat`] = 'Enter 0 or more.';
        if (!inRange(v.perKm, 0, 10000)) e[`${prefix}.perKm`] = 'Enter 0 or more.';
    };
    ld(f.longDist, 'restaurantRadiusKm', 'longDist');
    ld(f.shopLongDist, 'shopRadiusKm', 'shopLongDist');
    if (!inRange(f.timeCheck.maxMinutes, 10, 180) || !isWhole(f.timeCheck.maxMinutes)) e['timeCheck.maxMinutes'] = 'Whole minutes, 10–180.';
    if (!inRange(f.timeCheck.prepMinutes, 0, 120) || !isWhole(f.timeCheck.prepMinutes)) e['timeCheck.prepMinutes'] = 'Whole minutes, 0–120.';
    return e;
};

const tabOfError = (key: string): TabKey => {
    if (key === 'gst' || key === 'onlineFee') return 'payments';
    if (key.startsWith('grocery.') || key.startsWith('shopLongDist.')) return 'grocery';
    if (key.startsWith('longDist.') || key.startsWith('timeCheck.')) return 'food';
    if (key.startsWith('radius.')) return RADIUS_META[key.slice(7) as RadiusKey].tab;
    return 'payments';
};

// ── small building blocks ──

function Card({ title, subtitle, right, children }: { title: string; subtitle?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="rounded-lg border border-gray-200 bg-white dark:bg-transparent dark:border-gray-700">
            <header className="flex items-start justify-between gap-3 px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                <div>
                    <h3 className="font-semibold text-sm text-gray-800 dark:text-gray-100">{title}</h3>
                    {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
                </div>
                {right}
            </header>
            <div className="p-4">{children}</div>
        </section>
    );
}

function NumField({
    label,
    value,
    onChange,
    prefix,
    suffix,
    step = '1',
    error,
    hint,
    testId,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    prefix?: string;
    suffix?: string;
    step?: string;
    error?: string;
    hint?: React.ReactNode;
    testId?: string;
}) {
    return (
        <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">{label}</label>
            <div className={`flex items-stretch rounded-md border overflow-hidden bg-white dark:bg-transparent ${error ? 'border-red-400' : 'border-gray-300 dark:border-gray-600'}`}>
                {prefix && <span className="px-2.5 flex items-center text-sm text-gray-500 bg-gray-50 dark:bg-gray-800 border-r border-gray-200 dark:border-gray-600">{prefix}</span>}
                <input type="number" step={step} className="w-full px-3 py-2 text-sm outline-none bg-transparent" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
                {suffix && <span className="px-2.5 flex items-center text-sm text-gray-500 bg-gray-50 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-600">{suffix}</span>}
            </div>
            {error ? <p className="text-xs text-red-500 mt-1">{error}</p> : hint ? <p className="text-xs text-gray-400 mt-1">{hint}</p> : null}
        </div>
    );
}

function Presets({ options, value, onPick, format }: { options: number[]; value: string; onPick: (v: string) => void; format: (n: number) => string }) {
    return (
        <div className="flex flex-wrap gap-1.5 mt-2">
            {options.map((p) => (
                <button
                    type="button"
                    key={p}
                    onClick={() => onPick(String(p))}
                    className={`px-2.5 py-0.5 rounded-full text-xs border ${num(value) === p ? 'bg-gray-800 text-white border-gray-800' : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:border-gray-600'}`}
                >
                    {format(p)}
                </button>
            ))}
        </div>
    );
}

function RadiusCard({ k, value, onChange, error }: { k: RadiusKey; value: string; onChange: (v: string) => void; error?: string }) {
    const m = RADIUS_META[k];
    return (
        <Card title={m.title} subtitle={m.help}>
            <div className="max-w-[220px]">
                <NumField label="Distance" value={value} onChange={onChange} suffix="km" step="0.1" error={error} testId={`radius-${k}`} />
            </div>
            <Presets options={m.presets} value={value} onPick={onChange} format={(p) => (p === 0 ? 'No limit' : `${p} km`)} />
            {k === 'deliveryRiderSearchRadiusKm' && num(value) === 0 && <p className="text-xs text-amber-600 mt-2">Currently: no limit — every online rider gets the offer.</p>}
        </Card>
    );
}

// Zomato-style distance zones: normal fee → extra fee → not shown. Used for
// restaurants and for shops (each with its own settings).
function LongDistanceCard({
    title,
    subtitle,
    footer,
    value,
    onChange,
    maxKmText,
    errors,
    errorPrefix,
    testId,
}: {
    title: string;
    subtitle: React.ReactNode;
    footer: string;
    value: LongDistValue;
    onChange: (v: LongDistValue) => void;
    maxKmText: string;
    errors: FieldErrors;
    errorPrefix: string;
    testId: string;
}) {
    const normalKm = Number(value.normalKm) || 0;
    const maxKm = Number(maxKmText) || 0;
    const flat = Number(value.flat) || 0;
    const perKm = Number(value.perKm) || 0;
    const valid = normalKm > 0 && normalKm < maxKm;
    const feeAt = (km: number) => (km > normalKm ? Math.round(flat + Math.ceil(km - normalKm - 1e-9) * perKm) : 0);
    const scaleMax = Math.max(maxKm * 1.25, maxKm + 3);
    const pct = (km: number) => `${Math.min(100, (km / scaleMax) * 100)}%`;
    const examples = valid ? [normalKm - 1, normalKm + 0.8, (normalKm + maxKm) / 2, maxKm - 0.2].filter((k) => k > 0).map((k) => Math.round(k * 10) / 10) : [];
    return (
        <Card title={title} subtitle={subtitle}>
            {/* zone bar */}
            <div className="mb-4">
                <div className="relative h-9 rounded-md overflow-hidden border border-gray-200 flex text-[11px] font-medium">
                    <div className="h-full bg-green-100 text-green-800 flex items-center justify-center" style={{ width: valid ? pct(normalKm) : '0%' }}>
                        Normal
                    </div>
                    <div className="h-full bg-amber-100 text-amber-800 flex items-center justify-center" style={{ width: valid ? `calc(${pct(maxKm)} - ${pct(normalKm)})` : '0%' }}>
                        Extra fee
                    </div>
                    <div className="h-full flex-1 bg-gray-100 text-gray-500 flex items-center justify-center">Not shown</div>
                </div>
                <div className="relative h-5 text-[11px] text-gray-500">
                    <span className="absolute left-0">0 km</span>
                    {valid && (
                        <>
                            <span className="absolute -translate-x-1/2" style={{ left: pct(normalKm) }}>
                                {normalKm} km
                            </span>
                            <span className="absolute -translate-x-1/2" style={{ left: pct(maxKm) }}>
                                {maxKm} km
                            </span>
                        </>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <NumField
                    label="Normal delivery up to"
                    suffix="km"
                    step="0.1"
                    value={value.normalKm}
                    onChange={(v) => onChange({ ...value, normalKm: v })}
                    error={errors[`${errorPrefix}.normalKm`]}
                    testId={`${testId}-normal-km`}
                />
                <NumField label="Extra flat fee" prefix="₹" value={value.flat} onChange={(v) => onChange({ ...value, flat: v })} error={errors[`${errorPrefix}.flat`]} testId={`${testId}-flat`} />
                <NumField
                    label="+ per extra km"
                    prefix="₹"
                    value={value.perKm}
                    onChange={(v) => onChange({ ...value, perKm: v })}
                    error={errors[`${errorPrefix}.perKm`]}
                    testId={`${testId}-per-km`}
                />
            </div>

            {valid && (
                <div className="mt-4">
                    <div className="text-xs font-medium text-gray-500 mb-1.5">Preview</div>
                    <div className="rounded-md border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700 text-sm">
                        {examples.map((km) => (
                            <div key={km} className="flex items-center justify-between px-3 py-1.5">
                                <span className="text-gray-600 dark:text-gray-300">{km} km by road</span>
                                {km <= normalKm ? <span className="text-green-700">Normal fee</span> : <span className="text-amber-700">+₹{feeAt(km)} · "Extra delivery charges may apply"</span>}
                            </div>
                        ))}
                        <div className="flex items-center justify-between px-3 py-1.5">
                            <span className="text-gray-600 dark:text-gray-300">over {maxKm} km</span>
                            <span className="text-gray-500">Not shown</span>
                        </div>
                    </div>
                </div>
            )}
            <p className="text-xs text-gray-400 mt-3">{footer}</p>
        </Card>
    );
}

// ─────────────────────────────────────────────────────────────────────────────

export default function PlatformSettings() {
    const [tab, setTab] = useState<TabKey>('payments');
    const [form, setForm] = useState<FormState>(DEFAULT_FORM);
    const [saved, setSaved] = useState<FormState>(DEFAULT_FORM);
    const [current, setCurrent] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showErrors, setShowErrors] = useState(false);

    const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

    const fetchSettings = async () => {
        setLoading(true);
        try {
            const res = await getPlatformSettings();
            setCurrent(res?.data || null);
            if (res?.data) {
                const f = formFromApi(res.data);
                setForm(f);
                setSaved(f);
            }
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch platform settings.');
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchSettings();
    }, []);

    const errors = useMemo(() => validate(form), [form]);
    const errorTabs = useMemo(() => new Set(Object.keys(errors).map(tabOfError)), [errors]);
    const shownErrors = showErrors ? errors : {};
    const dirty = JSON.stringify(form) !== JSON.stringify(saved);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const keys = Object.keys(errors);
        if (keys.length) {
            setShowErrors(true);
            setTab(tabOfError(keys[0]));
            message.error('Fix the highlighted fields first.');
            return;
        }
        setIsSubmitting(true);
        try {
            await updatePlatformSettings({
                gstPercentage: Number(form.gst),
                onlinePaymentFeePercentage: Number(form.onlineFee),
                groceryDeliveryBaseFee: Number(form.grocery.base),
                groceryDeliveryBaseKm: Number(form.grocery.baseKm),
                groceryDeliveryPerKm: Number(form.grocery.perKm),
                groceryHandlingFee: Number(form.grocery.handling),
                ...Object.fromEntries(RADIUS_KEYS.map((k) => [k, Number(form.radius[k])])),
                normalDeliveryKm: Number(form.longDist.normalKm),
                longDistanceFlatFee: Math.round(Number(form.longDist.flat)),
                longDistancePerKm: Math.round(Number(form.longDist.perKm)),
                shopNormalDeliveryKm: Number(form.shopLongDist.normalKm),
                shopLongDistanceFlatFee: Math.round(Number(form.shopLongDist.flat)),
                shopLongDistancePerKm: Math.round(Number(form.shopLongDist.perKm)),
                deliveryTimeCheckEnabled: form.timeCheck.enabled,
                maxDeliveryMinutes: Math.round(Number(form.timeCheck.maxMinutes)),
                foodPrepMinutes: Math.round(Number(form.timeCheck.prepMinutes)),
                tooFarDisplay: form.timeCheck.tooFar,
            });
            message.success('Platform settings saved.');
            setShowErrors(false);
            fetchSettings();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save settings.');
        }
        setIsSubmitting(false);
    };

    const { grocery, radius, timeCheck } = form;
    const prep = Number(timeCheck.prepMinutes || 0);
    const groceryExampleFee = Number(grocery.base || 0) + Math.max(0, Math.ceil(4.2 - Number(grocery.baseKm || 0))) * Number(grocery.perKm || 0);
    const status = current?.deliveryTimeStatus;

    return (
        <div className="panel max-w-4xl">
            {/* header */}
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                    <h2 className="text-lg font-semibold">Platform Settings</h2>
                    <p className="text-sm text-gray-500">Fees, distances and limits for every service. Changes apply to the next list, search or order — no app update needed.</p>
                </div>
                {current?.updatedAt && <div className="text-xs text-gray-400 whitespace-nowrap pt-1">Last saved {new Date(current.updatedAt).toLocaleString()}</div>}
            </div>

            {loading ? (
                <div className="text-gray-500 py-10 text-center">Loading...</div>
            ) : (
                <form onSubmit={handleSubmit} noValidate>
                    {/* tabs */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-5">
                        {TABS.map((t) => {
                            const active = tab === t.key;
                            const hasError = showErrors && errorTabs.has(t.key);
                            return (
                                <button
                                    type="button"
                                    key={t.key}
                                    onClick={() => setTab(t.key)}
                                    className={`text-left rounded-lg border px-3 py-2.5 transition ${
                                        active ? 'border-gray-800 bg-gray-800 text-white dark:border-gray-200' : 'border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800'
                                    }`}
                                    data-testid={`settings-tab-${t.key}`}
                                >
                                    <div className="flex items-center gap-1.5 text-sm font-medium">
                                        {t.label}
                                        {hasError && <span className="inline-block w-2 h-2 rounded-full bg-red-500" title="Has errors" />}
                                    </div>
                                    <div className={`text-[11px] mt-0.5 ${active ? 'text-gray-300' : 'text-gray-400'}`}>{t.desc}</div>
                                </button>
                            );
                        })}
                    </div>

                    {/* ── Taxes & payments ── */}
                    {tab === 'payments' && (
                        <div className="grid gap-4">
                            <Card title="GST" subtitle="Applied to every food order's subtotal (menu items only, not the delivery fee). Only affects orders placed after saving.">
                                <div className="max-w-[220px]">
                                    <NumField label="GST rate" suffix="%" step="0.01" value={form.gst} onChange={(v) => set('gst', v)} error={shownErrors.gst} />
                                </div>
                            </Card>
                            <Card title="Online payment fee" subtitle="Charged on every food order paid online (not COD), on top of items + GST + delivery. Goes to the platform — restaurant and rider earnings are not affected.">
                                <div className="max-w-[220px]">
                                    <NumField label="Fee" suffix="%" step="0.01" value={form.onlineFee} onChange={(v) => set('onlineFee', v)} error={shownErrors.onlineFee} />
                                </div>
                            </Card>
                        </div>
                    )}

                    {/* ── Food delivery ── */}
                    {tab === 'food' && (
                        <div className="grid gap-4">
                            <RadiusCard k="restaurantRadiusKm" value={radius.restaurantRadiusKm} onChange={(v) => set('radius', { ...radius, restaurantRadiusKm: v })} error={shownErrors['radius.restaurantRadiusKm']} />
                            <LongDistanceCard
                                title="Long-distance delivery"
                                subtitle={
                                    <>
                                        Like Zomato: normal fee up to a distance, then the restaurant still shows with <b>"Extra delivery charges may apply"</b> and the delivery fee goes up — until
                                        the max distance above. Measured by road.
                                    </>
                                }
                                footer="Extra = flat fee + per-km fee for every started km past the normal distance. Added on top of the normal (surge-aware) delivery fee."
                                value={form.longDist}
                                onChange={(v) => set('longDist', v)}
                                maxKmText={radius.restaurantRadiusKm}
                                errors={shownErrors}
                                errorPrefix="longDist"
                                testId="long-distance"
                            />
                            <Card
                                title="Delivery time limit"
                                subtitle="Restaurants are also checked by road distance with live traffic. Delivery time = food prep + travel. Over the limit = too far; checkout always refuses it."
                                right={
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={timeCheck.enabled}
                                        onClick={() => set('timeCheck', { ...timeCheck, enabled: !timeCheck.enabled })}
                                        className={`shrink-0 inline-flex items-center gap-2 text-xs font-medium rounded-full pl-1 pr-3 py-1 border ${
                                            timeCheck.enabled ? 'bg-green-50 border-green-300 text-green-700' : 'bg-gray-50 border-gray-300 text-gray-500'
                                        }`}
                                        data-testid="time-check-enabled"
                                    >
                                        <span className={`w-4 h-4 rounded-full ${timeCheck.enabled ? 'bg-green-500' : 'bg-gray-300'}`} />
                                        {timeCheck.enabled ? 'On' : 'Off'}
                                    </button>
                                }
                            >
                                {status?.usingEstimates && (
                                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 mb-4 text-xs text-amber-800">
                                        <div className="font-medium mb-0.5">Using estimated road times — live Google traffic data isn't working</div>
                                        {status.googleKeyConfigured ? (
                                            <>
                                                Google refused the request. In Google Cloud Console → APIs &amp; Services, enable <b>Distance Matrix API</b> for the backend's Maps key and allow it under
                                                the key's API restrictions.
                                                {status.lastGoogleError?.message && <div className="mt-1 text-amber-700/80 break-words">Google said: {status.lastGoogleError.message}</div>}
                                            </>
                                        ) : (
                                            <>GOOGLE_MAPS_API_KEY isn't set on the backend.</>
                                        )}
                                        <div className="mt-1">Until then, times are estimated from straight-line distance (roads ≈ 1.35× longer, ~22 km/h).</div>
                                    </div>
                                )}
                                {status && !status.usingEstimates && status.googleKeyConfigured && (
                                    <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 mb-4 text-xs text-green-800">Live Google road distance &amp; traffic is working.</div>
                                )}

                                <fieldset disabled={!timeCheck.enabled} className={timeCheck.enabled ? '' : 'opacity-50'}>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <NumField
                                                label="Max delivery time"
                                                suffix="mins"
                                                value={timeCheck.maxMinutes}
                                                onChange={(v) => set('timeCheck', { ...timeCheck, maxMinutes: v })}
                                                error={shownErrors['timeCheck.maxMinutes']}
                                                testId="max-delivery-minutes"
                                            />
                                            <Presets options={[30, 40, 45, 60]} value={timeCheck.maxMinutes} onPick={(v) => set('timeCheck', { ...timeCheck, maxMinutes: v })} format={(p) => `${p} min`} />
                                        </div>
                                        <NumField
                                            label="Food prep time"
                                            suffix="mins"
                                            value={timeCheck.prepMinutes}
                                            onChange={(v) => set('timeCheck', { ...timeCheck, prepMinutes: v })}
                                            error={shownErrors['timeCheck.prepMinutes']}
                                            hint="Average time to cook & pack, added before the ride."
                                            testId="food-prep-minutes"
                                        />
                                    </div>

                                    <div className="mt-5">
                                        <div className="text-xs font-medium text-gray-600 dark:text-gray-300 mb-2">Too-far restaurants</div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {(
                                                [
                                                    ['hide', 'Hide them', 'Left out of the list and search — the customer never sees them.'],
                                                    ['show', 'Show as "Too far"', 'Listed last, greyed out with a message.'],
                                                ] as const
                                            ).map(([v, title, desc]) => (
                                                <label
                                                    key={v}
                                                    className={`rounded-md border p-3 cursor-pointer ${timeCheck.tooFar === v ? 'border-gray-800 ring-1 ring-gray-800' : 'border-gray-200 hover:bg-gray-50 dark:border-gray-700'}`}
                                                >
                                                    <div className="flex items-center gap-2 text-sm font-medium">
                                                        <input type="radio" name="tooFarDisplay" checked={timeCheck.tooFar === v} onChange={() => set('timeCheck', { ...timeCheck, tooFar: v })} />
                                                        {title}
                                                    </div>
                                                    <div className="text-xs text-gray-500 mt-1">{desc}</div>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                    <p className="text-xs text-gray-400 mt-3">
                                        Example: a restaurant 20 min away by road → {prep} + 20 = {prep + 20} min →{' '}
                                        {prep + 20 > Number(timeCheck.maxMinutes || 0) ? <b className="text-red-500">too far</b> : <b className="text-green-600">shown</b>}.
                                    </p>
                                </fieldset>
                            </Card>
                        </div>
                    )}

                    {/* ── Grocery delivery ── */}
                    {tab === 'grocery' && (
                        <div className="grid gap-4">
                            <Card
                                title="Delivery & handling fees"
                                subtitle={'Base fee covers the first few km, then a fee per extra km. Delivery is free once the cart reaches the shop\'s "free delivery above" amount (set per shop). Handling is a flat fee per order.'}
                            >
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <NumField label="Base delivery fee" prefix="₹" value={grocery.base} onChange={(v) => set('grocery', { ...grocery, base: v })} error={shownErrors['grocery.base']} testId="grocery-base" />
                                    <NumField label="Base fee covers the first" suffix="km" value={grocery.baseKm} onChange={(v) => set('grocery', { ...grocery, baseKm: v })} error={shownErrors['grocery.baseKm']} testId="grocery-baseKm" />
                                    <NumField label="Each extra km" prefix="₹" value={grocery.perKm} onChange={(v) => set('grocery', { ...grocery, perKm: v })} error={shownErrors['grocery.perKm']} testId="grocery-perKm" />
                                    <NumField
                                        label="Handling & packaging"
                                        prefix="₹"
                                        value={grocery.handling}
                                        onChange={(v) => set('grocery', { ...grocery, handling: v })}
                                        error={shownErrors['grocery.handling']}
                                        testId="grocery-handling"
                                    />
                                </div>
                                <p className="text-xs text-gray-400 mt-3">
                                    Example: a 4.2 km order pays ₹{groceryExampleFee} delivery + ₹{grocery.handling || 0} handling.
                                </p>
                            </Card>
                            <RadiusCard k="shopRadiusKm" value={radius.shopRadiusKm} onChange={(v) => set('radius', { ...radius, shopRadiusKm: v })} error={shownErrors['radius.shopRadiusKm']} />
                            <LongDistanceCard
                                title="Long-distance delivery"
                                subtitle={
                                    <>
                                        Normal fee up to a distance, then the shop still shows with <b>"Extra delivery charges may apply"</b> and the cart gets a <b>Long distance fee</b> line —
                                        until the max distance above. Measured by road.
                                    </>
                                }
                                footer="Extra = flat fee + per-km fee for every started km past the normal distance. Its own bill line on top of the delivery fee — still charged when the order gets free delivery."
                                value={form.shopLongDist}
                                onChange={(v) => set('shopLongDist', v)}
                                maxKmText={radius.shopRadiusKm}
                                errors={shownErrors}
                                errorPrefix="shopLongDist"
                                testId="shop-long-distance"
                            />
                        </div>
                    )}

                    {/* ── Riders ── */}
                    {tab === 'riders' && (
                        <div className="grid gap-4">
                            <RadiusCard
                                k="rideRiderSearchRadiusKm"
                                value={radius.rideRiderSearchRadiusKm}
                                onChange={(v) => set('radius', { ...radius, rideRiderSearchRadiusKm: v })}
                                error={shownErrors['radius.rideRiderSearchRadiusKm']}
                            />
                            <RadiusCard
                                k="deliveryRiderSearchRadiusKm"
                                value={radius.deliveryRiderSearchRadiusKm}
                                onChange={(v) => set('radius', { ...radius, deliveryRiderSearchRadiusKm: v })}
                                error={shownErrors['radius.deliveryRiderSearchRadiusKm']}
                            />
                        </div>
                    )}

                    {/* save bar — saves every tab at once */}
                    <div className="sticky bottom-0 mt-6 -mx-5 px-5 py-3 border-t border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-black/80 backdrop-blur flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs">
                            {showErrors && errorTabs.size > 0 ? (
                                <span className="text-red-500">Fix the fields marked in red ({[...errorTabs].map((t) => TABS.find((x) => x.key === t)?.label).join(', ')}).</span>
                            ) : dirty ? (
                                <span className="text-amber-600">You have unsaved changes.</span>
                            ) : (
                                <span className="text-gray-400">All changes saved.</span>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={!dirty || isSubmitting}
                                onClick={() => {
                                    setForm(saved);
                                    setShowErrors(false);
                                }}
                                className="px-4 py-2 rounded-md border border-gray-300 text-sm text-gray-600 disabled:opacity-40 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300"
                            >
                                Discard
                            </button>
                            <button disabled={isSubmitting || !dirty} className="submit-btn disabled:opacity-50" type="submit" data-testid="settings-save">
                                {isSubmitting ? 'Saving...' : 'Save changes'}
                            </button>
                        </div>
                    </div>
                </form>
            )}
        </div>
    );
}
