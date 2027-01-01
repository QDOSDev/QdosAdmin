import React, { useEffect, useRef, useState } from 'react';
import { message } from 'antd';
import Swal from 'sweetalert2';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import Tableempty from '../../Tableempty';
import { getPartyPayouts, completePartyPayout, rejectPartyPayout, PayoutPartyType } from '../../../services/qdosApi';

// One page for every payout: riders, restaurants and shops all request a
// withdrawal from their app; admin does the bank transfer by hand, then marks
// it Paid (with the UTR) or Rejects it (money goes back to their balance).
// Stored statuses: PENDING = "In process", COMPLETED = "Paid", REJECTED.

const PARTIES: { key: PayoutPartyType; label: string }[] = [
    { key: 'rider', label: 'Riders' },
    { key: 'restaurant', label: 'Restaurants' },
    { key: 'shop', label: 'Shops' },
];

const STATUS_TABS: { key: string; label: string; countKey?: 'inProcess' | 'paid' | 'rejected' }[] = [
    { key: 'PENDING', label: 'In process', countKey: 'inProcess' },
    { key: 'COMPLETED', label: 'Paid', countKey: 'paid' },
    { key: 'REJECTED', label: 'Rejected', countKey: 'rejected' },
    { key: '', label: 'All' },
];

const STATUS_LABEL: Record<string, string> = { PENDING: 'In process', COMPLETED: 'Paid', REJECTED: 'Rejected' };

const statusColor = (status: string) => {
    if (status === 'COMPLETED') return 'bg-green-100 text-green-700';
    if (status === 'REJECTED') return 'bg-red-100 text-red-700';
    return 'bg-yellow-100 text-yellow-700';
};

type Counts = Record<'inProcess' | 'paid' | 'rejected', { count: number; amount: number }>;

// who requested it — the populated field differs per party
const partyOf = (type: PayoutPartyType, p: any) => {
    if (type === 'rider') return { name: p.riderId?.name, phone: p.riderId?.phone };
    if (type === 'restaurant') return { name: p.restaurantId?.restaurantName, phone: p.restaurantId?.phone, owner: p.restaurantId?.ownerName };
    return { name: p.shopId?.shopName, phone: p.shopId?.phone, owner: p.shopId?.ownerName };
};

const inr = (n: number) => `₹${Math.round((Number(n) || 0) * 100) / 100}`;

export default function PayoutList() {
    const [party, setParty] = useState<PayoutPartyType>('rider');
    const [statusFilter, setStatusFilter] = useState('PENDING');
    const [list, setList] = useState<any[]>([]);
    const [counts, setCounts] = useState<Counts | null>(null);
    const [loading, setLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);

    const detailModal = useDisclosure();
    const [activePayout, setActivePayout] = useState<any>(null);

    const partyLabel = PARTIES.find((x) => x.key === party)!.label.replace(/s$/, '').toLowerCase();

    // switching tabs quickly can let an older request finish last — only the
    // newest request may update the table, so a tab never shows another tab's rows
    const requestSeq = useRef(0);

    const fetchList = async (page = 1) => {
        const seq = ++requestSeq.current;
        setLoading(true);
        setList([]);
        try {
            const res = await getPartyPayouts(party, { status: statusFilter || undefined, page, limit: 10 });
            if (seq !== requestSeq.current) return;
            setList(res?.payouts || []);
            setCounts(res?.counts || null);
            setCurrentPage(res?.currentPage || page);
            setTotalPages(res?.totalPages || 1);
        } catch (error: any) {
            if (seq !== requestSeq.current) return;
            message.error(error?.response?.data?.message || 'Failed to fetch payouts.');
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchList(1);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [party, statusFilter]);

    const openDetail = (payout: any) => {
        setActivePayout(payout);
        detailModal.onOpen();
    };

    const handleComplete = (payout: any) => {
        const who = partyOf(party, payout).name || partyLabel;
        Swal.fire({
            title: `Mark ${inr(payout.amount)} to ${who} as paid?`,
            text: "Do this only after you've actually sent the money. Enter the bank transfer's UTR/reference number.",
            icon: 'question',
            input: 'text',
            inputLabel: 'Transfer reference (UTR)',
            inputValidator: (value) => (!value ? 'A reference number is required' : undefined),
            showCancelButton: true,
            confirmButtonColor: getComputedStyle(document.documentElement).getPropertyValue('--yellow-color').trim(),
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Mark as paid',
        }).then(async (result) => {
            if (!result.isConfirmed) return;
            try {
                await completePartyPayout(party, payout._id, result.value);
                message.success('Payout marked as paid.');
                fetchList(currentPage);
            } catch (error: any) {
                message.error(error?.response?.data?.message || 'Failed to complete payout.');
            }
        });
    };

    const handleReject = (payout: any) => {
        const who = partyOf(party, payout).name || partyLabel;
        Swal.fire({
            title: `Reject payout request from ${who}?`,
            text: `${inr(payout.amount)} goes back to their available balance.`,
            icon: 'warning',
            input: 'text',
            inputLabel: 'Reason (shown to them)',
            inputValidator: (value) => (!value ? 'A reason is required' : undefined),
            showCancelButton: true,
            confirmButtonColor: '#d33',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Reject',
        }).then(async (result) => {
            if (!result.isConfirmed) return;
            try {
                await rejectPartyPayout(party, payout._id, result.value);
                message.success('Payout rejected.');
                fetchList(currentPage);
            } catch (error: any) {
                message.error(error?.response?.data?.message || 'Failed to reject payout.');
            }
        });
    };

    const bank = (b: any) => {
        if (!b) return '-';
        if (b.accountNumber) return `${b.bankName || 'Bank'} •••• ${String(b.accountNumber).slice(-4)}`;
        return b.upiId ? `UPI: ${b.upiId}` : '-';
    };

    return (
        <div className="panel">
            <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">Payouts</h2>
            </div>

            {/* who */}
            <div className="flex gap-2 mb-3">
                {PARTIES.map((p) => (
                    <button
                        key={p.key}
                        className={`px-4 py-2 rounded-md text-sm font-medium border ${party === p.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300'}`}
                        onClick={() => {
                            setParty(p.key);
                            setStatusFilter('PENDING');
                        }}
                    >
                        {p.label}
                    </button>
                ))}
            </div>

            {/* status */}
            <div className="flex flex-wrap gap-2 mb-4 border-b">
                {STATUS_TABS.map((t) => {
                    const c = t.countKey && counts ? counts[t.countKey] : null;
                    const active = statusFilter === t.key;
                    return (
                        <button
                            key={t.key || 'all'}
                            className={`px-3 py-2 text-sm -mb-px border-b-2 ${active ? 'border-orange-500 text-orange-600 font-semibold' : 'border-transparent text-gray-500'}`}
                            onClick={() => setStatusFilter(t.key)}
                        >
                            {t.label}
                            {c && (
                                <span className="ml-1 text-xs text-gray-400">
                                    ({c.count}
                                    {c.count ? ` · ${inr(c.amount)}` : ''})
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {statusFilter === 'PENDING' && (counts?.inProcess.count || 0) > 0 && (
                <div className="mb-4 rounded-md border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
                    {counts!.inProcess.count} request{counts!.inProcess.count === 1 ? '' : 's'} waiting for your bank transfer ({inr(counts!.inProcess.amount)}). The {partyLabel} sees these as
                    “In process” — send the money, then click <b>Mark Paid</b> with the UTR.
                </div>
            )}

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">{PARTIES.find((x) => x.key === party)!.label.replace(/s$/, '')}</th>
                            <th className="px-4 py-3 text-left">Amount</th>
                            <th className="px-4 py-3 text-left">Pay to</th>
                            <th className="px-4 py-3 text-left">Status</th>
                            <th className="px-4 py-3 text-left">Requested</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            [...Array(5)].map((_, i) => (
                                <tr key={i} className="border-b">
                                    <td className="px-4 py-3" colSpan={6}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ))
                        ) : list.length === 0 ? (
                            <Tableempty length={6} />
                        ) : (
                            list.map((p: any) => {
                                const who = partyOf(party, p);
                                return (
                                    <tr key={p._id} className="border-b last:border-b-0 hover:shadow-sm">
                                        <td className="px-4 py-3 font-medium">
                                            {who.name || '-'}
                                            <div className="text-xs text-gray-400">{[who.owner, who.phone].filter(Boolean).join(' · ')}</div>
                                        </td>
                                        <td className="px-4 py-3">{inr(p.amount)}</td>
                                        <td className="px-4 py-3">{bank(p.bankDetailsSnapshot)}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${statusColor(p.status)}`}>{p.statusLabel || STATUS_LABEL[p.status] || p.status}</span>
                                            {p.status === 'COMPLETED' && p.referenceId && <div className="text-xs text-gray-400 mt-1">UTR {p.referenceId}</div>}
                                        </td>
                                        <td className="px-4 py-3">
                                            {p.createdAt ? new Date(p.createdAt).toLocaleString() : '-'}
                                            {p.processedAt && <div className="text-xs text-gray-400">Done {new Date(p.processedAt).toLocaleString()}</div>}
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex gap-3">
                                                <button className="text-xs underline text-blue-600" onClick={() => openDetail(p)}>
                                                    View
                                                </button>
                                                {p.status === 'PENDING' && (
                                                    <>
                                                        <button className="text-xs underline text-green-600" onClick={() => handleComplete(p)}>
                                                            Mark Paid
                                                        </button>
                                                        <button className="text-xs underline text-red-600" onClick={() => handleReject(p)}>
                                                            Reject
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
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

            <Modal isOpen={detailModal.isOpen} onOpenChange={detailModal.onOpenChange} size="lg">
                <ModalContent>
                    {() =>
                        activePayout && (
                            <>
                                <ModalHeader>Payout Request</ModalHeader>
                                <ModalBody>
                                    <div className="grid gap-3 pb-4 text-sm">
                                        <div className="flex justify-between">
                                            <span className="font-medium">{inr(activePayout.amount)}</span>
                                            <span className={`px-2 py-1 rounded-md text-xs font-medium ${statusColor(activePayout.status)}`}>
                                                {activePayout.statusLabel || STATUS_LABEL[activePayout.status]}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 border-t pt-2">
                                            <div>
                                                <div className="text-gray-500">{PARTIES.find((x) => x.key === party)!.label.replace(/s$/, '')}</div>
                                                <div>{partyOf(party, activePayout).name || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500">Phone</div>
                                                <div>{partyOf(party, activePayout).phone || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500">Account Holder</div>
                                                <div>{activePayout.bankDetailsSnapshot?.accountHolderName || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500">Account Number</div>
                                                <div>{activePayout.bankDetailsSnapshot?.accountNumber || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500">IFSC</div>
                                                <div>{activePayout.bankDetailsSnapshot?.ifscCode || '-'}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500">Bank</div>
                                                <div>{activePayout.bankDetailsSnapshot?.bankName || '-'}</div>
                                            </div>
                                            {activePayout.bankDetailsSnapshot?.upiId && (
                                                <div>
                                                    <div className="text-gray-500">UPI ID</div>
                                                    <div>{activePayout.bankDetailsSnapshot.upiId}</div>
                                                </div>
                                            )}
                                        </div>
                                        <div className="text-xs text-gray-400">Bank details are frozen from when this payout was requested — later changes don't affect it.</div>
                                        {activePayout.status === 'COMPLETED' && (
                                            <div className="border-t pt-2">
                                                <div className="text-gray-500">Reference (UTR)</div>
                                                <div>{activePayout.referenceId}</div>
                                            </div>
                                        )}
                                        {activePayout.status === 'REJECTED' && (
                                            <div className="border-t pt-2">
                                                <div className="text-gray-500">Rejection Reason</div>
                                                <div>{activePayout.rejectionReason}</div>
                                            </div>
                                        )}
                                    </div>
                                </ModalBody>
                            </>
                        )
                    }
                </ModalContent>
            </Modal>
        </div>
    );
}
