import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import Swal from 'sweetalert2';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import ViewIcon from '../../../../public/assets/APSIcon/View';
import Tableempty from '../../Tableempty';
import LocationMap, { PinKind } from '../../../components/LocationMap';
import { getUsers, getUserById, blockUser, unblockUser } from '../../../services/qdosApi';

const LABEL_CLS: Record<string, string> = {
    home: 'bg-blue-50 text-blue-700',
    work: 'bg-purple-50 text-purple-700',
    other: 'bg-gray-100 text-gray-600',
};

export default function UserList() {
    const viewModal = useDisclosure();
    const [activeUser, setActiveUser] = useState<any>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    // which saved address is showing its map (one at a time keeps the modal light)
    const [openMapId, setOpenMapId] = useState<string | null>(null);

    const openViewModal = async (user: any) => {
        setActiveUser(user);
        setOpenMapId(null);
        viewModal.onOpen();
        setDetailLoading(true);
        try {
            const res = await getUserById(user._id);
            setActiveUser(res?.data || user);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch user details.');
        }
        setDetailLoading(false);
    };

    const [list, setList] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [roleFilter, setRoleFilter] = useState('');
    const [search, setSearch] = useState('');
    const [searchInput, setSearchInput] = useState('');

    const fetchList = async (page = 1) => {
        setLoading(true);
        try {
            const res = await getUsers({ role: (roleFilter as any) || undefined, q: search || undefined, page, limit: 10 });
            setList(res?.users || []);
            setCurrentPage(res?.currentPage || page);
            setTotalPages(res?.totalPages || 1);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch users.');
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchList(1);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roleFilter, search]);

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setSearch(searchInput.trim());
    };

    const handleToggleBlock = (user: any) => {
        Swal.fire({
            title: user.isBlocked ? 'Unblock this user?' : 'Block this user?',
            text: user.isBlocked ? undefined : "This invalidates their session immediately and stops them from placing new orders.",
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: getComputedStyle(document.documentElement).getPropertyValue('--yellow-color').trim(),
            cancelButtonColor: '#d33',
            confirmButtonText: user.isBlocked ? 'Yes, unblock' : 'Yes, block',
        }).then(async (result) => {
            if (!result.isConfirmed) return;
            try {
                if (user.isBlocked) {
                    await unblockUser(user._id);
                } else {
                    await blockUser(user._id);
                }
                message.success('User updated.');
                fetchList(currentPage);
            } catch (error: any) {
                message.error(error?.response?.data?.message || 'Failed to update user.');
            }
        });
    };

    return (
        <div className="panel">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-semibold">Users</h2>
                <div className="flex flex-wrap items-center gap-3">
                    <select className="border border-gray-300 rounded-md px-3 py-2" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                        <option value="">All roles</option>
                        <option value="user">User</option>
                        <option value="partner">Partner</option>
                    </select>
                    <form className="flex gap-2" onSubmit={handleSearchSubmit}>
                        <input
                            className="border border-gray-300 rounded-md px-3 py-2"
                            placeholder="Search phone, name, email"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                        />
                        <button type="submit" className="submit-btn">
                            Search
                        </button>
                    </form>
                </div>
            </div>

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">Name</th>
                            <th className="px-4 py-3 text-left">Phone</th>
                            <th className="px-4 py-3 text-left">Email</th>
                            <th className="px-4 py-3 text-left">Role</th>
                            <th className="px-4 py-3 text-left">Status</th>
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
                            list.map((u: any) => (
                                <tr key={u._id} className="border-b last:border-b-0 hover:shadow-sm">
                                    <td className="px-4 py-3">{u.name || '-'}</td>
                                    <td className="px-4 py-3">{u.phone}</td>
                                    <td className="px-4 py-3">{u.email || '-'}</td>
                                    <td className="px-4 py-3 capitalize">{u.role}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-1 rounded-md text-xs font-medium ${u.isBlocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                                            {u.isBlocked ? 'Blocked' : 'Active'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-3">
                                            <span className="cursor-pointer" onClick={() => openViewModal(u)} title="View details & addresses">
                                                <ViewIcon className="h-5 w-5 text-gray-500" />
                                            </span>
                                            {u.role !== 'admin' && (
                                                <button className="text-xs underline text-blue-600" onClick={() => handleToggleBlock(u)}>
                                                    {u.isBlocked ? 'Unblock' : 'Block'}
                                                </button>
                                            )}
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

            <Modal isOpen={viewModal.isOpen} onOpenChange={viewModal.onOpenChange} size="3xl" scrollBehavior="inside">
                <ModalContent>
                    {() => (
                        <>
                            <ModalHeader>{activeUser?.name || activeUser?.phone || 'User'}</ModalHeader>
                            <ModalBody>
                                <div className="grid gap-5 pb-4 text-sm">
                                    {detailLoading && <div className="h-4 w-1/3 bg-gray-100 rounded animate-pulse" />}
                                    <div className="flex items-center gap-4">
                                        {activeUser?.profilePhoto?.url && <img src={activeUser.profilePhoto.url} alt="Profile" className="h-16 w-16 rounded-full object-cover border border-gray-200" />}
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600 flex-1">
                                            <Field label="Phone" value={activeUser?.phone} />
                                            <Field label="Email" value={activeUser?.email} />
                                            <Field label="Role" value={activeUser?.role} />
                                            <Field label="Status" value={activeUser?.isBlocked ? `Blocked${activeUser?.blockedReason ? ` (${activeUser.blockedReason})` : ''}` : 'Active'} />
                                            <Field label="Verified" value={activeUser?.isVerified ? 'Yes' : 'No'} />
                                            <Field label="Rating" value={activeUser?.rating?.count ? `${activeUser.rating.average} (${activeUser.rating.count})` : undefined} />
                                            <Field label="Joined" value={activeUser?.createdAt ? new Date(activeUser.createdAt).toLocaleString() : undefined} />
                                        </div>
                                    </div>

                                    <div className="border-t pt-3">
                                        <div className="font-medium mb-2">Saved Addresses ({activeUser?.addresses?.length || 0})</div>
                                        {activeUser?.addresses?.length ? (
                                            <div className="grid gap-3">
                                                {activeUser.addresses.map((a: any) => (
                                                    <div key={a._id} className="rounded-md border border-gray-200 p-3">
                                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                                            <span className={`px-2 py-0.5 rounded-md text-xs font-medium capitalize ${LABEL_CLS[a.label] || LABEL_CLS.other}`}>{a.label}</span>
                                                            {a.isDefault && <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-green-100 text-green-700">Default</span>}
                                                        </div>
                                                        <div className="text-gray-800">{a.fullAddress}</div>
                                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-gray-600 mt-2">
                                                            <Field label="Street" value={a.street} />
                                                            <Field label="Area" value={a.area} />
                                                            <Field label="Landmark" value={a.landmark} />
                                                            <Field label="Receiver" value={[a.receiverName, a.receiverPhone].filter(Boolean).join(' · ') || 'Account holder'} />
                                                            <Field label="Instructions" value={a.deliveryInstructions} />
                                                            <Field label="Coordinates" value={a.coordinates?.length === 2 ? `${a.coordinates[1]}, ${a.coordinates[0]}` : undefined} />
                                                        </div>
                                                        {a.photos?.length > 0 && (
                                                            <div className="flex flex-wrap gap-2 mt-2">
                                                                {a.photos.map((p: any) => (
                                                                    <a key={p.public_id || p.url} href={p.url} target="_blank" rel="noreferrer">
                                                                        <img src={p.url} alt="Location" className="h-16 w-16 object-cover rounded border border-gray-200" />
                                                                    </a>
                                                                ))}
                                                            </div>
                                                        )}
                                                        {a.coordinates?.length === 2 && (
                                                            <div className="mt-2">
                                                                <button type="button" className="text-xs underline text-blue-600" onClick={() => setOpenMapId(openMapId === a._id ? null : a._id)}>
                                                                    {openMapId === a._id ? 'Hide map' : 'Show on map'}
                                                                </button>
                                                                {openMapId === a._id && (
                                                                    <div className="mt-2">
                                                                        <LocationMap
                                                                            kind={(['home', 'work'].includes(a.label) ? a.label : 'other') as PinKind}
                                                                            title={`${a.label ? a.label[0].toUpperCase() + a.label.slice(1) : 'Address'} · ${activeUser?.name || activeUser?.phone || ''}`}
                                                                            address={a.fullAddress}
                                                                            lat={a.coordinates[1]}
                                                                            lng={a.coordinates[0]}
                                                                            height={240}
                                                                        />
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="text-gray-500">No saved addresses.</div>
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
