import React, { useEffect, useRef, useState } from 'react';
import { message } from 'antd';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import Edit from '../../../../public/assets/APSIcon/Edit';
import Tableempty from '../../Tableempty';
import {
    getAdvertisements,
    uploadAdvertisements,
    updateAdvertisement,
    deleteAdvertisement,
    getCoupons,
    Advertisement,
    AdvertisementCoupon,
    AdvertisementType,
    BANNER_PLACEMENTS,
    BannerPlacement,
    AdMediaType,
} from '../../../services/qdosApi';

const MAX_FILES = 10;
const MB = 1024 * 1024;

// what a banner can be — same types and size caps as the backend
const MEDIA_RULES: Record<AdMediaType, { label: string; maxBytes: number }> = {
    IMAGE: { label: 'Picture', maxBytes: 5 * MB },
    GIF: { label: 'GIF', maxBytes: 15 * MB },
    VIDEO: { label: 'Video', maxBytes: 30 * MB },
};
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime';
const mediaTypeOfFile = (type: string): AdMediaType | null => {
    if (type === 'image/gif') return 'GIF';
    if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) return 'IMAGE';
    if (['video/mp4', 'video/webm', 'video/quicktime'].includes(type)) return 'VIDEO';
    return null;
};

// a picture/GIF as <img>, a video muted and looping like the app plays it
function MediaView({ url, mediaType, className }: { url?: string; mediaType?: AdMediaType; className: string }) {
    if (!url) return null;
    return mediaType === 'VIDEO' ? <video src={url} className={className} autoPlay muted loop playsInline /> : <img src={url} alt="" className={className} />;
}

export const PLACEMENT_LABELS: Record<BannerPlacement, string> = {
    HOME: 'Home',
    FOOD: 'Food',
    GROCERY: 'Groceries',
    RIDES: 'Rides',
    SERVICES: 'Services',
    FOOD_CART: 'Food cart (promo card)',
    GROCERY_CART: 'Grocery cart (promo card)',
};

const TYPE_INFO: Record<AdvertisementType, { label: string; one: string; help: string }> = {
    BANNER: { label: 'Banners', one: 'Banner', help: 'The carousel at the top of each user-app screen. A wide image fits best (about 3:1).' },
    AD: { label: 'Ads', one: 'Ad', help: "Your own ads, shown as a row of cards further down each screen (the home screen's ads section). A card-shaped image fits best (about 3:2)." },
};

// the cart promo cards (inside the food / grocery cart)
const isCartPlacement = (p: BannerPlacement) => p === 'FOOD_CART' || p === 'GROCERY_CART';

// coupons that make sense on a screen: food cart → food coupons, grocery
// cart → grocery coupons, every other screen → food and ride coupons
const couponsFor = (placement: BannerPlacement, all: AdvertisementCoupon[]) =>
    all.filter((c) => (placement === 'FOOD_CART' ? c.appliesTo === 'ORDER' : placement === 'GROCERY_CART' ? c.appliesTo === 'GROCERY' : c.appliesTo === 'ORDER' || c.appliesTo === 'RIDE'));

const toDateInput = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');

const COUPON_KIND: Record<AdvertisementCoupon['appliesTo'], string> = { ORDER: 'Food', RIDE: 'Ride', GROCERY: 'Grocery' };

// "FLAT150 · Food · ₹150 off"
const couponLabel = (c: AdvertisementCoupon) =>
    `${c.code} · ${COUPON_KIND[c.appliesTo] || c.appliesTo} · ${c.discountType === 'PERCENTAGE' ? `${c.discountValue}% off` : c.discountType === 'FREE_DELIVERY' ? 'Free delivery' : `₹${c.discountValue} off`}`;

interface BannerForm {
    type: AdvertisementType;
    placement: BannerPlacement;
    title: string;
    subtitle: string;
    ctaText: string;
    linkUrl: string;
    coupon: string;
    displayOrder: string;
    startDate: string;
    endDate: string;
}

const emptyForm = (type: AdvertisementType = 'BANNER', placement: BannerPlacement = 'HOME'): BannerForm => ({
    type,
    placement,
    title: '',
    subtitle: '',
    ctaText: '',
    linkUrl: '',
    coupon: '',
    displayOrder: '',
    startDate: '',
    endDate: '',
});

// roughly how the app draws it: the image, with the optional text + button
// over it — full width for a banner, a smaller card for an ad
function BannerPreview({ imageUrl, mediaType, form }: { imageUrl?: string; mediaType?: AdMediaType; form: BannerForm }) {
    return (
        <div className={`relative rounded-xl overflow-hidden border border-gray-200 bg-gray-100 ${form.type === 'AD' ? 'w-56 h-36' : 'w-full h-36'}`} data-testid="banner-preview">
            <MediaView url={imageUrl} mediaType={mediaType} className="absolute inset-0 w-full h-full object-cover" />
            {(form.title || form.subtitle || form.ctaText) && (
                <div className="absolute inset-0 bg-gradient-to-r from-black/55 to-transparent p-4 flex flex-col justify-center gap-1">
                    {form.title && <div className={`text-white font-bold leading-tight ${form.type === 'AD' ? 'text-sm' : 'text-lg max-w-[60%]'}`}>{form.title}</div>}
                    {form.subtitle && <div className={`text-white/90 text-xs ${form.type === 'AD' ? '' : 'max-w-[55%]'}`}>{form.subtitle}</div>}
                    {form.ctaText && <span className="mt-2 self-start px-3 py-1 rounded-full bg-yellow-400 text-gray-900 text-xs font-semibold">{form.ctaText}</span>}
                </div>
            )}
        </div>
    );
}

export default function AdvertisementList() {
    const [list, setList] = useState<Advertisement[]>([]);
    const [counts, setCounts] = useState<Record<string, number>>({});
    const [kind, setKind] = useState<AdvertisementType>('BANNER');
    const [tab, setTab] = useState<BannerPlacement | ''>('');
    const [loading, setLoading] = useState(true);

    const uploadModal = useDisclosure();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [files, setFiles] = useState<File[]>([]);
    const [filePreview, setFilePreview] = useState<string | undefined>();
    const [filePreviewType, setFilePreviewType] = useState<AdMediaType | undefined>();
    const [uploading, setUploading] = useState(false);

    const editModal = useDisclosure();
    const [editingAd, setEditingAd] = useState<Advertisement | null>(null);
    const [form, setForm] = useState<BannerForm>(emptyForm());
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [coupons, setCoupons] = useState<AdvertisementCoupon[]>([]);

    const fetchList = async () => {
        setLoading(true);
        try {
            const res = await getAdvertisements({ type: kind, placement: tab || undefined, limit: 100 });
            setList(res?.ads || []);
            setCounts(res?.counts || {});
        } catch (error: any) {
            message.error(error?.response?.data?.message || `Failed to fetch ${TYPE_INFO[kind].label.toLowerCase()}.`);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchList();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, kind]);

    useEffect(() => {
        // offers a banner can link to — which ones fit depends on the screen (couponsFor)
        getCoupons({ status: 'active', limit: 500 })
            .then((res) => setCoupons((res?.coupons || []).filter((c: AdvertisementCoupon) => ['ORDER', 'RIDE', 'GROCERY'].includes(c.appliesTo))))
            .catch(() => {
                // non-critical -- the dropdown just only offers "No offer"
            });
    }, []);

    useEffect(
        () => () => {
            if (filePreview) URL.revokeObjectURL(filePreview);
        },
        [filePreview],
    );

    const totalCount = Object.values(counts).reduce((a, b) => a + b, 0);

    const openUploadModal = () => {
        setForm(emptyForm(kind, tab || 'HOME'));
        setEditingAd(null);
        setFiles([]);
        setFilePreview(undefined);
        setFilePreviewType(undefined);
        uploadModal.onOpen();
    };

    const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const picked = e.target.files ? Array.from(e.target.files) : [];
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (picked.length === 0) return;

        // mirror the backend's multer limits so the admin gets a clear message up front
        if (picked.length > MAX_FILES) return message.error(`You can upload at most ${MAX_FILES} files at once.`);
        const invalid = picked.filter((f) => !mediaTypeOfFile(f.type));
        if (invalid.length > 0) return message.error(`Use JPG, PNG, WEBP, GIF, MP4, WEBM or MOV. Not allowed: ${invalid.map((f) => f.name).join(', ')}`);
        const tooLarge = picked.filter((f) => f.size > MEDIA_RULES[mediaTypeOfFile(f.type)!].maxBytes);
        if (tooLarge.length > 0) return message.error(`Too large (pictures 5MB, GIFs 15MB, videos 30MB): ${tooLarge.map((f) => f.name).join(', ')}`);

        setFiles(picked);
        setFilePreview(URL.createObjectURL(picked[0]));
        setFilePreviewType(mediaTypeOfFile(picked[0].type) || undefined);
    };

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (files.length === 0) return message.error('Choose at least one picture, GIF or video.');
        setUploading(true);
        try {
            const res = await uploadAdvertisements(
                files,
                form.placement,
                {
                    title: form.title.trim(),
                    subtitle: form.subtitle.trim(),
                    ctaText: form.ctaText.trim(),
                    linkUrl: form.linkUrl.trim(),
                    coupon: form.coupon,
                },
                form.type,
            );
            const created = res?.data?.created || [];
            const failed: { filename: string; error: string }[] = res?.data?.failed || [];
            if (failed.length > 0) {
                message.warning(`${created.length} uploaded, ${failed.length} failed: ${failed.map((f) => `${f.filename} (${f.error})`).join(', ')}`, 6);
            } else {
                message.success(`${created.length} ${TYPE_INFO[form.type].one.toLowerCase()}(s) added to ${PLACEMENT_LABELS[form.placement]}.`);
            }
            uploadModal.onClose();
            fetchList();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Upload failed.');
        }
        setUploading(false);
    };

    const toggleActive = async (ad: Advertisement) => {
        try {
            await updateAdvertisement(ad._id, { isActive: !ad.isActive });
            message.success(`${TYPE_INFO[ad.type || 'BANNER'].one} ${ad.isActive ? 'paused' : 'activated'}.`);
            fetchList();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to update.');
        }
    };

    const openEditModal = (ad: Advertisement) => {
        setEditingAd(ad);
        setForm({
            type: ad.type || 'BANNER',
            placement: ad.placement || 'HOME',
            title: ad.title || '',
            subtitle: ad.subtitle || '',
            ctaText: ad.ctaText || '',
            linkUrl: ad.linkUrl || '',
            coupon: ad.coupon?._id || '',
            displayOrder: String(ad.displayOrder ?? ''),
            startDate: toDateInput(ad.startDate),
            endDate: toDateInput(ad.endDate),
        });
        editModal.onOpen();
    };

    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingAd) return;
        if (form.startDate && form.endDate && form.endDate < form.startDate) return message.error('End date must be after start date.');
        setIsSubmitting(true);
        try {
            await updateAdvertisement(editingAd._id, {
                type: form.type,
                placement: form.placement,
                title: form.title.trim(),
                subtitle: form.subtitle.trim(),
                ctaText: form.ctaText.trim(),
                linkUrl: form.linkUrl.trim(),
                coupon: form.coupon || null,
                ...(form.displayOrder !== '' && { displayOrder: Number(form.displayOrder) }),
                startDate: form.startDate ? new Date(`${form.startDate}T00:00:00`).toISOString() : null,
                endDate: form.endDate ? new Date(`${form.endDate}T23:59:59`).toISOString() : null,
            });
            message.success(`${TYPE_INFO[form.type].one} saved.`);
            editModal.onClose();
            fetchList();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save.');
        }
        setIsSubmitting(false);
    };

    const handleDelete = async (ad: Advertisement) => {
        const one = TYPE_INFO[ad.type || 'BANNER'].one;
        if (!window.confirm(`Delete this ${one.toLowerCase()}? This removes the image permanently.`)) return;
        try {
            await deleteAdvertisement(ad._id);
            message.success(`${one} deleted.`);
            fetchList();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to delete.');
        }
    };

    const textFields = (
        <>
            <div className="input-field">
                <label>Title (optional)</label>
                <input
                    type="text"
                    className="w-full border border-gray-300 rounded-md"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Tasty Meals"
                    data-testid="banner-title"
                />
            </div>
            <div className="input-field">
                <label>Subtitle (optional)</label>
                <input
                    type="text"
                    className="w-full border border-gray-300 rounded-md"
                    value={form.subtitle}
                    onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                    placeholder="e.g. Your favorite meals, now on your screen"
                />
            </div>
            <div className="input-field">
                <label>Button text (optional)</label>
                <input
                    type="text"
                    className="w-full border border-gray-300 rounded-md"
                    value={form.ctaText}
                    onChange={(e) => setForm({ ...form, ctaText: e.target.value })}
                    placeholder="e.g. Explore Now"
                    data-testid="banner-cta"
                />
            </div>
            <div className="input-field">
                <label>Link (optional)</label>
                <input
                    type="text"
                    className="w-full border border-gray-300 rounded-md"
                    value={form.linkUrl}
                    onChange={(e) => setForm({ ...form, linkUrl: e.target.value })}
                    placeholder={form.coupon ? 'Not used while an offer is linked' : 'Deep link or URL to open when tapped'}
                    disabled={!!form.coupon}
                />
            </div>
            <div className="input-field col-span-2">
                <label>Linked offer (optional)</label>
                <select className="w-full border border-gray-300 rounded-md" value={form.coupon} onChange={(e) => setForm({ ...form, coupon: e.target.value })} data-testid="banner-coupon">
                    <option value="">No offer</option>
                    {/* keep the current one selectable even after it has ended */}
                    {editingAd?.coupon && !coupons.some((c) => c._id === editingAd.coupon!._id) && (
                        <option value={editingAd.coupon._id}>{couponLabel(editingAd.coupon)} (ended)</option>
                    )}
                    {couponsFor(form.placement, coupons).map((c) => (
                        <option key={c._id} value={c._id}>
                            {couponLabel(c)}
                        </option>
                    ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">
                    {isCartPlacement(form.placement)
                        ? `Cart promo card: tapping it applies this coupon in the ${form.placement === 'FOOD_CART' ? 'food' : 'grocery'} cart. Leave "No offer" for an image-only card. `
                        : 'Tapping opens the offer: a Food coupon shows the restaurants it works at, a Ride coupon opens ride booking with the code applied. '}
                    The app stops showing this once the coupon expires, is paused or is used up.
                </p>
            </div>
        </>
    );

    const placementSelect = (
        <>
            <div className="input-field">
                <label>Show as</label>
                <select
                    className="w-full border border-gray-300 rounded-md"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as AdvertisementType })}
                    data-testid="banner-type"
                >
                    <option value="BANNER">Banner (top carousel)</option>
                    <option value="AD">Ad (ads row)</option>
                </select>
            </div>
            <div className="input-field">
                <label>Show on screen</label>
                <select
                    className="w-full border border-gray-300 rounded-md"
                    value={form.placement}
                    onChange={(e) => setForm({ ...form, placement: e.target.value as BannerPlacement })}
                    data-testid="banner-placement"
                >
                    {BANNER_PLACEMENTS.map((p) => (
                        <option key={p} value={p}>
                            {PLACEMENT_LABELS[p]}
                        </option>
                    ))}
                </select>
            </div>
        </>
    );

    return (
        <div className="panel">
            <div className="flex items-center justify-between mb-4">
                <div>
                    <h2 className="text-lg font-semibold">Banners &amp; Ads</h2>
                    <p className="text-sm text-gray-500 mt-1">{TYPE_INFO[kind].help} Add an image, and optionally a title, subtitle and button drawn over it.</p>
                </div>
                <button className="submit-btn" onClick={openUploadModal} data-testid="banner-add">
                    + Add {TYPE_INFO[kind].one}(s)
                </button>
            </div>

            <div className="inline-flex rounded-md border border-gray-300 overflow-hidden mb-3">
                {(['BANNER', 'AD'] as AdvertisementType[]).map((k) => (
                    <button key={k} data-testid={`kind-${k}`} className={`px-4 py-2 text-sm font-medium ${kind === k ? 'bg-gray-800 text-white' : 'bg-white text-gray-700'}`} onClick={() => setKind(k)}>
                        {TYPE_INFO[k].label}
                    </button>
                ))}
            </div>

            <div className="flex flex-wrap gap-2 mb-4">
                {([['', 'All'], ...BANNER_PLACEMENTS.map((p) => [p, PLACEMENT_LABELS[p]])] as [BannerPlacement | '', string][]).map(([key, label]) => (
                    <button
                        key={key || 'all'}
                        data-testid={`banner-tab-${key || 'ALL'}`}
                        className={`px-3 py-1.5 rounded-md text-sm border ${tab === key ? 'bg-gray-800 text-white border-gray-800' : 'border-gray-300 text-gray-700'}`}
                        onClick={() => setTab(key)}
                    >
                        {label} <span className="ml-1 text-xs opacity-80">{key ? (counts[key] ?? 0) : totalCount}</span>
                    </button>
                ))}
            </div>

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">Preview</th>
                            <th className="px-4 py-3 text-left">Screen</th>
                            <th className="px-4 py-3 text-left">Text</th>
                            <th className="px-4 py-3 text-left">Opens</th>
                            <th className="px-4 py-3 text-left">Order</th>
                            <th className="px-4 py-3 text-left">Schedule</th>
                            <th className="px-4 py-3 text-left">Active</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            [...Array(3)].map((_, i) => (
                                <tr key={i} className="border-b">
                                    <td className="px-4 py-3" colSpan={8}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ))
                        ) : list.length === 0 ? (
                            <Tableempty length={8} />
                        ) : (
                            list.map((ad) => (
                                <tr key={ad._id} className="border-b last:border-b-0 hover:shadow-sm" data-testid={`banner-row-${ad._id}`}>
                                    <td className="px-4 py-3">
                                        <div className="relative w-fit">
                                            <MediaView url={ad.image.url} mediaType={ad.image.mediaType} className="h-12 w-20 object-cover rounded-md border border-gray-200" />
                                            {ad.image.mediaType && ad.image.mediaType !== 'IMAGE' && (
                                                <span className="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[10px] text-white">{ad.image.mediaType === 'VIDEO' ? '▶ Video' : 'GIF'}</span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className="px-2 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700">{PLACEMENT_LABELS[ad.placement || 'HOME']}</span>
                                    </td>
                                    <td className="px-4 py-3 max-w-[220px]">
                                        {ad.title || ad.subtitle || ad.ctaText ? (
                                            <>
                                                <div className="font-medium truncate">{ad.title || '—'}</div>
                                                {ad.subtitle && <div className="text-xs text-gray-500 truncate">{ad.subtitle}</div>}
                                                {ad.ctaText && <div className="text-xs text-gray-500">Button: {ad.ctaText}</div>}
                                            </>
                                        ) : (
                                            <span className="text-gray-400">Image only</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 max-w-[180px] truncate">
                                        {ad.coupon ? (
                                            <>
                                                <span className="px-2 py-1 rounded-md text-xs font-medium bg-yellow-50 text-yellow-800">{couponLabel(ad.coupon)}</span>
                                                {ad.couponUsable === false && (
                                                    <div className="text-xs text-red-500 mt-1 whitespace-normal">
                                                        {ad.couponHiddenReason === 'WALLET' ? (
                                                            <>
                                                                Promo wallet too low — hidden in app.{' '}
                                                                <a href="/qdos/wallet" className="underline">
                                                                    Top up
                                                                </a>
                                                            </>
                                                        ) : (
                                                            'Offer ended — hidden in app'
                                                        )}
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            ad.linkUrl || <span className="text-gray-400">—</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">{ad.displayOrder}</td>
                                    <td className="px-4 py-3 text-xs text-gray-500">
                                        {ad.startDate || ad.endDate ? (
                                            <>
                                                {ad.startDate ? new Date(ad.startDate).toLocaleDateString() : 'now'} → {ad.endDate ? new Date(ad.endDate).toLocaleDateString() : 'forever'}
                                            </>
                                        ) : (
                                            'Always'
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        <label className="inline-flex items-center cursor-pointer">
                                            <input type="checkbox" checked={ad.isActive} onChange={() => toggleActive(ad)} />
                                            <span className={`ml-2 px-2 py-1 rounded-md text-xs font-medium ${ad.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                                                {ad.isActive ? 'Active' : 'Paused'}
                                            </span>
                                        </label>
                                    </td>
                                    <td className="px-4 py-3 flex items-center gap-3">
                                        <span className="cursor-pointer" onClick={() => openEditModal(ad)} data-testid="banner-edit">
                                            <Edit className="h-5 w-5 text-gray-500" />
                                        </span>
                                        <button type="button" className="text-red-500 text-sm" onClick={() => handleDelete(ad)}>
                                            Delete
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <Modal isOpen={uploadModal.isOpen} onOpenChange={uploadModal.onOpenChange} size="2xl" scrollBehavior="inside">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Add {TYPE_INFO[form.type].one}(s)</ModalHeader>
                            <ModalBody>
                                <form className="grid grid-cols-2 gap-4 pb-4" onSubmit={handleUpload}>
                                    {placementSelect}
                                    <div className="input-field col-span-2">
                                        <label>
                                            Picture, GIF or video <span className="text-red-500">*</span>{' '}
                                            <span className="text-gray-400 font-normal">
                                                (up to {MAX_FILES} files — {form.type === 'AD' ? 'about 3:2' : 'wide, about 3:1'} fits best)
                                            </span>
                                        </label>
                                        <p className="text-xs text-gray-400 mb-1">JPG / PNG / WEBP up to 5MB · GIF up to 15MB · MP4 / WEBM / MOV up to 30MB (keep videos short, 5–15 sec; they play muted and on loop).</p>
                                        <input ref={fileInputRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={handleFilesSelected} data-testid="banner-files" />
                                        <button
                                            type="button"
                                            className="w-fit whitespace-nowrap px-4 py-2 border border-gray-300 rounded-md text-sm hover:bg-gray-50"
                                            onClick={() => fileInputRef.current?.click()}
                                        >
                                            {files.length
                                                ? `${files.length} file(s) chosen (${files.map((f) => MEDIA_RULES[mediaTypeOfFile(f.type)!].label).join(', ')}) — change`
                                                : 'Choose files'}
                                        </button>
                                    </div>
                                    {textFields}
                                    {files.length > 1 && (
                                        <p className="col-span-2 text-xs text-gray-500">The text above is applied to every file in this upload; you can edit each banner afterwards.</p>
                                    )}
                                    <div className="col-span-2">
                                        <BannerPreview imageUrl={filePreview} mediaType={filePreviewType} form={form} />
                                    </div>
                                    <div className="col-span-2 flex justify-start gap-2 mt-2">
                                        <button type="button" className="Close-btn" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button disabled={uploading} className="submit-btn" type="submit" data-testid="banner-upload-submit">
                                            {uploading ? 'Uploading...' : 'Upload'}
                                        </button>
                                    </div>
                                </form>
                            </ModalBody>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={editModal.isOpen} onOpenChange={editModal.onOpenChange} size="2xl" scrollBehavior="inside">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Edit {TYPE_INFO[form.type].one}</ModalHeader>
                            <ModalBody>
                                <form className="grid grid-cols-2 gap-4 pb-4" onSubmit={handleSaveEdit}>
                                    <div className="col-span-2">
                                        <BannerPreview imageUrl={editingAd?.image.url} mediaType={editingAd?.image.mediaType} form={form} />
                                    </div>
                                    {placementSelect}
                                    {textFields}
                                    <div className="input-field">
                                        <label>Display order</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={form.displayOrder}
                                            onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                                        />
                                    </div>
                                    <div className="input-field" />
                                    <div className="input-field">
                                        <label>Show from (optional)</label>
                                        <input
                                            type="date"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={form.startDate}
                                            onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                                        />
                                    </div>
                                    <div className="input-field">
                                        <label>Show until (optional)</label>
                                        <input type="date" className="w-full border border-gray-300 rounded-md" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                                    </div>
                                    <div className="col-span-2 flex justify-start gap-2 mt-2">
                                        <button type="button" className="Close-btn" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button disabled={isSubmitting} className="submit-btn" type="submit" data-testid="banner-save">
                                            {isSubmitting ? 'Wait...' : 'Save'}
                                        </button>
                                    </div>
                                </form>
                            </ModalBody>
                        </>
                    )}
                </ModalContent>
            </Modal>
        </div>
    );
}
