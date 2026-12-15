import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import Swal from 'sweetalert2';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import Edit from '../../../../public/assets/APSIcon/Edit';
import ViewIcon from '../../../../public/assets/APSIcon/View';
import Tableempty from '../../Tableempty';
import LocationMap from '../../../components/LocationMap';
import TimePicker from '../../../components/TimePicker';
import { getShops, getShopById, updateShopStatus, blockShop, unblockShop, editShop, setShopCommission, ShopStatus, SHOP_CATEGORIES } from '../../../services/qdosApi';

const STATUS_TABS: (ShopStatus | '')[] = ['', 'pending', 'approved', 'rejected', 'inactive'];
const STATUS_LABEL: Record<string, string> = { '': 'All', pending: 'Pending', approved: 'Approved', rejected: 'Rejected', inactive: 'Inactive' };
const STATUS_CLS: Record<string, string> = {
    pending: 'bg-yellow-50 text-yellow-700',
    approved: 'bg-green-100 text-green-700',
    rejected: 'bg-red-50 text-red-600',
    inactive: 'bg-gray-100 text-gray-600',
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOC_KEYS = ['panCard', 'aadharCard', 'fssaiLicense', 'gstin'];
const docLabel = (key: string) => ({ panCard: 'PAN Card', aadharCard: 'Aadhar Card', fssaiLicense: 'FSSAI License', gstin: 'GSTIN' })[key] || key;
const catLabel = (c?: string) => (c ? c.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (x) => x.toUpperCase()) : '-');

const emptyEditForm = {
    shopName: '',
    category: 'OTHER',
    ownerName: '',
    email: '',
    phone: '',
    address: '',
    landmark: '',
    lat: '',
    lng: '',
    operatingDays: [] as string[],
    openingTime: '',
    closingTime: '',
    isSameTiming: true,
    minOrderValue: '',
    freeDeliveryAbove: '',
};

export default function ShopList() {
    const [list, setList] = useState<any[]>([]);
    const [counts, setCounts] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [statusFilter, setStatusFilter] = useState<ShopStatus | ''>('pending');
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');

    const editModal = useDisclosure();
    const commissionModal = useDisclosure();
    const viewModal = useDisclosure();
    const [active, setActive] = useState<any>(null);
    const [editForm, setEditForm] = useState(emptyEditForm);
    const [commissionForm, setCommissionForm] = useState<{ type: 'PERCENTAGE' | 'FIXED'; value: number }>({ type: 'PERCENTAGE', value: 0 });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setDebounced(search.trim()), 350);
        return () => clearTimeout(t);
    }, [search]);

    const fetchList = async (page = 1) => {
        setLoading(true);
        try {
            const res = await getShops({ status: statusFilter || undefined, search: debounced || undefined, page, limit: 10 });
            setList(res?.data?.shops || []);
            setCounts(res?.data?.counts || {});
            setCurrentPage(res?.data?.pagination?.page ?? page);
            setTotalPages(res?.data?.pagination?.totalPages || 1);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch shops.');
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchList(1);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter, debounced]);

    const refreshActive = async (id: string) => {
        try {
            const res = await getShopById(id);
            setActive(res?.data);
        } catch {
            // the list refresh still shows the new state
        }
    };

    const approve = async (shop: any) => {
        const res = await Swal.fire({
            title: `Approve ${shop.shopName}?`,
            text: 'The shop goes live and the shopkeeper can go online. They get a notification.',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Approve',
            confirmButtonColor: '#16a34a',
        });
        if (!res.isConfirmed) return;
        try {
            await updateShopStatus(shop._id, 'approved');
            message.success(`${shop.shopName} approved.`);
            fetchList(currentPage);
            if (viewModal.isOpen) refreshActive(shop._id);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to approve.');
        }
    };

    const reject = async (shop: any) => {
        const res = await Swal.fire({
            title: `Reject ${shop.shopName}?`,
            text: 'Tell the shopkeeper what to fix — they see this and can resubmit.',
            input: 'textarea',
            inputPlaceholder: 'e.g. PAN card photo is blurry, please upload a clear one',
            inputValidator: (v) => (!v?.trim() ? 'A reason is required' : undefined),
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Reject',
            confirmButtonColor: '#dc2626',
        });
        if (!res.isConfirmed) return;
        try {
            await updateShopStatus(shop._id, 'rejected', res.value.trim());
            message.success(`${shop.shopName} rejected.`);
            fetchList(currentPage);
            if (viewModal.isOpen) refreshActive(shop._id);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to reject.');
        }
    };

    const setStatus = async (shop: any, status: ShopStatus) => {
        if (status === 'approved') return approve(shop);
        if (status === 'rejected') return reject(shop);
        try {
            await updateShopStatus(shop._id, status);
            message.success('Status updated.');
            fetchList(currentPage);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to update status.');
        }
    };

    const handleToggleBlock = (shop: any) => {
        Swal.fire({
            title: shop.isBlocked ? 'Unblock this shop?' : 'Block this shop?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: getComputedStyle(document.documentElement).getPropertyValue('--yellow-color').trim(),
            cancelButtonColor: '#d33',
            confirmButtonText: shop.isBlocked ? 'Yes, unblock' : 'Yes, block',
        }).then(async (result) => {
            if (!result.isConfirmed) return;
            try {
                if (shop.isBlocked) await unblockShop(shop._id);
                else await blockShop(shop._id);
                message.success('Shop updated.');
                fetchList(currentPage);
            } catch (error: any) {
                message.error(error?.response?.data?.message || 'Failed to update shop.');
            }
        });
    };

    const openViewModal = async (shop: any) => {
        setActive(shop);
        viewModal.onOpen();
        setDetailLoading(true);
        await refreshActive(shop._id);
        setDetailLoading(false);
    };

    const openEditModal = (shop: any) => {
        setActive(shop);
        const coords = shop.location?.coordinates || [];
        setEditForm({
            shopName: shop.shopName || '',
            category: shop.category || 'OTHER',
            ownerName: shop.ownerName || '',
            email: shop.email || '',
            phone: shop.phone || '',
            address: shop.location?.address || '',
            landmark: shop.location?.landmark || '',
            lng: coords[0] !== undefined ? String(coords[0]) : '',
            lat: coords[1] !== undefined ? String(coords[1]) : '',
            operatingDays: shop.operatingDays || [],
            openingTime: shop.openingTime || '',
            closingTime: shop.closingTime || '',
            isSameTiming: shop.isSameTiming ?? true,
            minOrderValue: shop.minOrderValue ? String(shop.minOrderValue) : '',
            freeDeliveryAbove: shop.freeDeliveryAbove != null ? String(shop.freeDeliveryAbove) : '',
        });
        editModal.onOpen();
    };

    const openCommissionModal = (shop: any) => {
        setActive(shop);
        setCommissionForm({ type: shop.commission?.type || 'PERCENTAGE', value: shop.commission?.value || 0 });
        commissionModal.onOpen();
    };

    const toggleDay = (day: string) =>
        setEditForm((prev) => ({ ...prev, operatingDays: prev.operatingDays.includes(day) ? prev.operatingDays.filter((d) => d !== day) : [...prev.operatingDays, day] }));

    const handleEditSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!active) return;
        setIsSubmitting(true);
        try {
            const payload: Record<string, any> = {
                shopName: editForm.shopName,
                category: editForm.category,
                ownerName: editForm.ownerName,
                email: editForm.email,
                phone: editForm.phone,
                operatingDays: editForm.operatingDays,
                openingTime: editForm.openingTime,
                closingTime: editForm.closingTime,
                isSameTiming: editForm.isSameTiming,
                minOrderValue: editForm.minOrderValue === '' ? 0 : Number(editForm.minOrderValue),
                freeDeliveryAbove: editForm.freeDeliveryAbove === '' ? null : Number(editForm.freeDeliveryAbove),
            };
            if (editForm.lat !== '' && editForm.lng !== '') {
                payload.location = { coordinates: [Number(editForm.lng), Number(editForm.lat)], address: editForm.address, landmark: editForm.landmark };
            }
            await editShop(active._id, payload);
            message.success('Shop updated.');
            editModal.onClose();
            fetchList(currentPage);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to update shop.');
        }
        setIsSubmitting(false);
    };

    const handleCommissionSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!active) return;
        setIsSubmitting(true);
        try {
            await setShopCommission(active._id, commissionForm.type, Number(commissionForm.value));
            message.success('Commission updated.');
            commissionModal.onClose();
            fetchList(currentPage);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to update commission.');
        }
        setIsSubmitting(false);
    };

    const totalCount = Object.values(counts).reduce((a, b) => a + b, 0);

    return (
        <div className="panel">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                    <h2 className="text-lg font-semibold">Shops</h2>
                    <p className="text-sm text-gray-500 mt-1">Shopkeepers who onboarded from the partner app. Review their details and documents, then approve or reject.</p>
                </div>
                <input
                    className="border border-gray-300 rounded-md text-sm py-1.5 px-3 min-w-[240px]"
                    placeholder="Search shop, owner, phone, city"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    data-testid="shop-search"
                />
            </div>

            <div className="flex flex-wrap gap-2 mb-4">
                {STATUS_TABS.map((s) => (
                    <button
                        key={s || 'all'}
                        data-testid={`shop-tab-${s || 'all'}`}
                        className={`px-3 py-1.5 rounded-md text-sm border ${statusFilter === s ? 'bg-gray-800 text-white border-gray-800' : 'border-gray-300 text-gray-700'}`}
                        onClick={() => setStatusFilter(s)}
                    >
                        {STATUS_LABEL[s]} <span className="ml-1 text-xs opacity-80">{s ? counts[s] ?? 0 : totalCount}</span>
                    </button>
                ))}
            </div>

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">Shop</th>
                            <th className="px-4 py-3 text-left">Owner</th>
                            <th className="px-4 py-3 text-left">City</th>
                            <th className="px-4 py-3 text-left">Status</th>
                            <th className="px-4 py-3 text-left">Blocked</th>
                            <th className="px-4 py-3 text-left">Commission</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            [...Array(4)].map((_, i) => (
                                <tr key={i} className="border-b">
                                    <td className="px-4 py-3" colSpan={7}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ))
                        ) : list.length === 0 ? (
                            <Tableempty length={7} />
                        ) : (
                            list.map((s: any) => (
                                <tr key={s._id} className="border-b last:border-b-0 hover:shadow-sm" data-testid={`shop-row-${s._id}`}>
                                    <td className="px-4 py-3">
                                        <div className="font-medium">{s.shopName}</div>
                                        <div className="text-xs text-gray-500">
                                            {catLabel(s.category)} · {new Date(s.createdAt).toLocaleDateString()}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div>{s.ownerName}</div>
                                        <div className="text-xs text-gray-500">{s.phone}</div>
                                    </td>
                                    <td className="px-4 py-3">{s.city || '-'}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-1 rounded-md text-xs font-medium ${STATUS_CLS[s.status]}`} data-testid="shop-status">
                                            {STATUS_LABEL[s.status]}
                                        </span>
                                        {s.status === 'rejected' && s.rejectionReason && <div className="text-xs text-red-500 mt-1 max-w-[200px]">{s.rejectionReason}</div>}
                                    </td>
                                    <td className="px-4 py-3">
                                        <button
                                            className={`px-2 py-1 rounded-md text-xs font-medium ${s.isBlocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}
                                            onClick={() => handleToggleBlock(s)}
                                        >
                                            {s.isBlocked ? 'Blocked' : 'Active'}
                                        </button>
                                    </td>
                                    <td className="px-4 py-3">{s.commission ? `${s.commission.value}${s.commission.type === 'PERCENTAGE' ? '%' : ''}` : '-'}</td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-3">
                                            {s.status === 'pending' && (
                                                <>
                                                    <button className="px-2 py-1 rounded-md text-xs font-medium bg-green-600 text-white" onClick={() => approve(s)} data-testid="shop-approve">
                                                        Approve
                                                    </button>
                                                    <button className="px-2 py-1 rounded-md text-xs font-medium border border-red-300 text-red-600" onClick={() => reject(s)} data-testid="shop-reject">
                                                        Reject
                                                    </button>
                                                </>
                                            )}
                                            <span className="cursor-pointer" onClick={() => openViewModal(s)} title="View details & documents" data-testid="shop-view">
                                                <ViewIcon className="h-5 w-5 text-gray-500" />
                                            </span>
                                            <span className="cursor-pointer" onClick={() => openEditModal(s)} title="Edit">
                                                <Edit className="h-5 w-5 text-gray-500" />
                                            </span>
                                            <button className="text-xs underline text-blue-600" onClick={() => openCommissionModal(s)}>
                                                Commission
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <div className="pagination-container">
                <div className="pagination-controls">
                    <button className="pagination-button" disabled={currentPage <= 1} onClick={() => fetchList(currentPage - 1)}>
                        ‹ Prev
                    </button>
                    <span className="px-3 text-sm text-gray-600">
                        Page {currentPage} of {totalPages}
                    </span>
                    <button className="pagination-button" disabled={currentPage >= totalPages} onClick={() => fetchList(currentPage + 1)}>
                        Next ›
                    </button>
                </div>
            </div>

            <Modal isOpen={editModal.isOpen} onOpenChange={editModal.onOpenChange} size="3xl" scrollBehavior="inside">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Edit Shop</ModalHeader>
                            <ModalBody>
                                <form className="grid gap-4 pb-4" onSubmit={handleEditSubmit}>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="input-field">
                                            <label>Shop Name</label>
                                            <input className="w-full border border-gray-300 rounded-md" value={editForm.shopName} onChange={(e) => setEditForm({ ...editForm, shopName: e.target.value })} />
                                        </div>
                                        <div className="input-field">
                                            <label>Category</label>
                                            <select className="w-full border border-gray-300 rounded-md" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}>
                                                {SHOP_CATEGORIES.map((c) => (
                                                    <option key={c} value={c}>
                                                        {catLabel(c)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="input-field">
                                            <label>Owner Name</label>
                                            <input className="w-full border border-gray-300 rounded-md" value={editForm.ownerName} onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })} />
                                        </div>
                                        <div className="input-field">
                                            <label>Phone</label>
                                            <input className="w-full border border-gray-300 rounded-md" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                                        </div>
                                        <div className="input-field col-span-2">
                                            <label>Email</label>
                                            <input className="w-full border border-gray-300 rounded-md" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium text-sm mb-2">Location</div>
                                        <div className="mb-4">
                                            <LocationMap
                                                kind="shop"
                                                title={editForm.shopName}
                                                address={editForm.address}
                                                lat={editForm.lat}
                                                lng={editForm.lng}
                                                onChange={(lat, lng) => setEditForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }))}
                                                onAddress={(address) => setEditForm((prev) => ({ ...prev, address }))}
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="input-field col-span-2">
                                                <label>Address</label>
                                                <input className="w-full border border-gray-300 rounded-md" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
                                            </div>
                                            <div className="input-field col-span-2">
                                                <label>Landmark</label>
                                                <input className="w-full border border-gray-300 rounded-md" value={editForm.landmark} onChange={(e) => setEditForm({ ...editForm, landmark: e.target.value })} />
                                            </div>
                                            <div className="input-field">
                                                <label>Latitude</label>
                                                <input type="number" step="any" className="w-full border border-gray-300 rounded-md" value={editForm.lat} onChange={(e) => setEditForm({ ...editForm, lat: e.target.value })} />
                                            </div>
                                            <div className="input-field">
                                                <label>Longitude</label>
                                                <input type="number" step="any" className="w-full border border-gray-300 rounded-md" value={editForm.lng} onChange={(e) => setEditForm({ ...editForm, lng: e.target.value })} />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium text-sm mb-2">Operating Hours</div>
                                        <div className="flex flex-wrap gap-2 mb-3">
                                            {DAYS.map((day) => (
                                                <button
                                                    type="button"
                                                    key={day}
                                                    onClick={() => toggleDay(day)}
                                                    className={`px-3 py-1 rounded-md text-xs font-medium border ${editForm.operatingDays.includes(day) ? 'bg-[#E2AD17] text-white border-[#E2AD17]' : 'bg-white text-gray-600 border-gray-300'}`}
                                                >
                                                    {day}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="input-field">
                                                <label>Opening Time</label>
                                                <TimePicker padHour value={editForm.openingTime} onChange={(v) => setEditForm((prev) => ({ ...prev, openingTime: v }))} />
                                            </div>
                                            <div className="input-field">
                                                <label>Closing Time</label>
                                                <TimePicker padHour value={editForm.closingTime} onChange={(v) => setEditForm((prev) => ({ ...prev, closingTime: v }))} />
                                            </div>
                                        </div>
                                        <div className="input-field flex items-center gap-2 mt-3">
                                            <input type="checkbox" checked={editForm.isSameTiming} onChange={(e) => setEditForm({ ...editForm, isSameTiming: e.target.checked })} />
                                            <label>Same timing every operating day</label>
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium text-sm mb-1">Customer ordering</div>
                                        <p className="text-xs text-gray-500 mb-2">Shown on the shop card in the customer app.</p>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="input-field">
                                                <label>Minimum order (₹)</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    className="w-full border border-gray-300 rounded-md"
                                                    placeholder="0 = no minimum"
                                                    value={editForm.minOrderValue}
                                                    onChange={(e) => setEditForm({ ...editForm, minOrderValue: e.target.value })}
                                                    data-testid="shop-min-order"
                                                />
                                            </div>
                                            <div className="input-field">
                                                <label>Free delivery above (₹)</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    className="w-full border border-gray-300 rounded-md"
                                                    placeholder="Empty = never free"
                                                    value={editForm.freeDeliveryAbove}
                                                    onChange={(e) => setEditForm({ ...editForm, freeDeliveryAbove: e.target.value })}
                                                    data-testid="shop-free-delivery"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex justify-start gap-2 mt-2">
                                        <button type="button" className="Close-btn" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button disabled={isSubmitting} className="submit-btn" type="submit" data-testid="shop-edit-save">
                                            {isSubmitting ? 'Wait...' : 'Save'}
                                        </button>
                                    </div>
                                </form>
                            </ModalBody>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={commissionModal.isOpen} onOpenChange={commissionModal.onOpenChange} size="md">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Set Commission</ModalHeader>
                            <ModalBody>
                                <form className="grid gap-3 pb-4" onSubmit={handleCommissionSubmit}>
                                    <div className="input-field">
                                        <label>Type</label>
                                        <select className="w-full border border-gray-300 rounded-md" value={commissionForm.type} onChange={(e) => setCommissionForm({ ...commissionForm, type: e.target.value as 'PERCENTAGE' | 'FIXED' })}>
                                            <option value="PERCENTAGE">Percentage</option>
                                            <option value="FIXED">Fixed</option>
                                        </select>
                                    </div>
                                    <div className="input-field">
                                        <label>Value</label>
                                        <input type="number" className="w-full border border-gray-300 rounded-md" value={commissionForm.value} onChange={(e) => setCommissionForm({ ...commissionForm, value: Number(e.target.value) })} />
                                    </div>
                                    <div className="flex justify-start gap-2 mt-2">
                                        <button type="button" className="Close-btn" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button disabled={isSubmitting} className="submit-btn" type="submit">
                                            {isSubmitting ? 'Wait...' : 'Save'}
                                        </button>
                                    </div>
                                </form>
                            </ModalBody>
                        </>
                    )}
                </ModalContent>
            </Modal>

            <Modal isOpen={viewModal.isOpen} onOpenChange={viewModal.onOpenChange} size="3xl" scrollBehavior="inside">
                <ModalContent>
                    {() => (
                        <>
                            <ModalHeader>
                                <div className="flex items-center gap-3">
                                    <span>{active?.shopName}</span>
                                    {active?.status && <span className={`px-2 py-1 rounded-md text-xs font-medium ${STATUS_CLS[active.status]}`}>{STATUS_LABEL[active.status]}</span>}
                                </div>
                            </ModalHeader>
                            <ModalBody>
                                <div className="grid gap-5 pb-4 text-sm" data-testid="shop-detail">
                                    {detailLoading && <div className="h-4 w-1/3 bg-gray-100 rounded animate-pulse" />}
                                    {active?.status === 'rejected' && active?.rejectionReason && (
                                        <div className="rounded-md bg-red-50 border border-red-200 text-red-700 px-3 py-2">Rejected: {active.rejectionReason}</div>
                                    )}
                                    {active?.coverImage?.url && <img src={active.coverImage.url} alt="Shop cover" className="w-full h-40 object-cover rounded-lg border border-gray-200" />}
                                    <div>
                                        <div className="font-medium mb-1">Basic Info</div>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600">
                                            <Field label="Category" value={catLabel(active?.category)} />
                                            <Field label="Owner Name" value={active?.ownerName} />
                                            <Field label="Email" value={active?.email} />
                                            <Field label="Phone" value={active?.phone} />
                                            <Field label="City" value={active?.city} />
                                            <Field label="Online" value={active?.isOnline ? 'Yes' : 'No'} />
                                            <Field label="Blocked" value={active?.isBlocked ? 'Yes' : 'No'} />
                                            <Field label="Applied" value={active?.createdAt ? new Date(active.createdAt).toLocaleString() : undefined} />
                                            <Field label="Last reviewed" value={active?.reviewedAt ? new Date(active.reviewedAt).toLocaleString() : undefined} />
                                            <Field label="Minimum order" value={active?.minOrderValue ? `₹${active.minOrderValue}` : 'None'} />
                                            <Field label="Free delivery above" value={active?.freeDeliveryAbove != null ? `₹${active.freeDeliveryAbove}` : 'Never'} />
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium mb-1">Location</div>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600">
                                            <Field label="Address" value={active?.location?.address} />
                                            <Field label="Landmark" value={active?.location?.landmark} />
                                            <Field label="Coordinates" value={active?.location?.coordinates?.join(', ')} />
                                        </div>
                                        <div className="mt-3">
                                            <LocationMap
                                                kind="shop"
                                                title={active?.shopName}
                                                address={active?.location?.address}
                                                lat={active?.location?.coordinates?.[1]}
                                                lng={active?.location?.coordinates?.[0]}
                                            />
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium mb-1">Operating Hours</div>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600">
                                            <Field label="Days" value={active?.operatingDays?.join(', ')} />
                                            <Field label="Opening" value={active?.openingTime} />
                                            <Field label="Closing" value={active?.closingTime} />
                                            <Field label="Same timing daily" value={active?.isSameTiming ? 'Yes' : 'No'} />
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium mb-2">Documents</div>
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                            {DOC_KEYS.map((key) => {
                                                const url = active?.documents?.[key]?.url;
                                                return (
                                                    <div key={key} className="rounded-md border border-gray-200 p-2">
                                                        <div className="text-xs text-gray-500 mb-1">{docLabel(key)}</div>
                                                        {url ? (
                                                            <a href={url} target="_blank" rel="noreferrer" data-testid={`shop-doc-${key}`}>
                                                                {/\.pdf($|\?)/i.test(url) ? (
                                                                    <span className="text-blue-700 underline text-xs">Open PDF</span>
                                                                ) : (
                                                                    <img src={url} alt={docLabel(key)} className="h-20 w-full object-cover rounded" />
                                                                )}
                                                            </a>
                                                        ) : (
                                                            <span className="text-xs text-gray-400">Not provided</span>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                    <div className="border-t pt-3">
                                        <div className="font-medium mb-1">Login Account</div>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600">
                                            <Field label="Name" value={active?.partnerId?.userId?.name} />
                                            <Field label="Login Phone" value={active?.partnerId?.userId?.phone} />
                                            <Field label="Verified" value={active?.partnerId?.userId?.isVerified ? 'Yes' : 'No'} />
                                        </div>
                                    </div>
                                    <div className="border-t pt-3 flex flex-wrap items-center gap-2">
                                        <span className="text-gray-500 mr-1">Change status:</span>
                                        {active?.status !== 'approved' && (
                                            <button className="px-3 py-1.5 rounded-md text-xs font-medium bg-green-600 text-white" onClick={() => approve(active)} data-testid="shop-detail-approve">
                                                Approve
                                            </button>
                                        )}
                                        {active?.status !== 'rejected' && (
                                            <button className="px-3 py-1.5 rounded-md text-xs font-medium border border-red-300 text-red-600" onClick={() => reject(active)}>
                                                Reject
                                            </button>
                                        )}
                                        {active?.status === 'approved' && (
                                            <button className="px-3 py-1.5 rounded-md text-xs font-medium border border-gray-300 text-gray-700" onClick={() => setStatus(active, 'inactive')}>
                                                Mark inactive
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </ModalBody>
                        </>
                    )}
                </ModalContent>
            </Modal>
        </div>
    );
}

function Field({ label, value }: { label: string; value?: string | number | null }) {
    return (
        <div>
            <div className="text-gray-400 text-xs">{label}</div>
            <div>{value === undefined || value === null || value === '' ? '-' : value}</div>
        </div>
    );
}
