import React, { useEffect, useRef, useState } from 'react';
import { message } from 'antd';
import Swal from 'sweetalert2';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import Edit from '../../../../public/assets/APSIcon/Edit';
import Tableempty from '../../Tableempty';
import { getGroceryCategories, createGroceryCategory, updateGroceryCategory, deleteGroceryCategory, GroceryCategory } from '../../../services/qdosApi';

const MAX_SIZE = 5 * 1024 * 1024;

export default function GroceryCategories() {
    const [list, setList] = useState<GroceryCategory[]>([]);
    const [loading, setLoading] = useState(true);
    const modal = useDisclosure();
    const [editing, setEditing] = useState<GroceryCategory | null>(null);
    const [name, setName] = useState('');
    const [order, setOrder] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | undefined>();
    const [saving, setSaving] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    const load = async () => {
        setLoading(true);
        try {
            const res = await getGroceryCategories();
            setList(res?.data || []);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to load categories.');
        }
        setLoading(false);
    };

    useEffect(() => {
        load();
    }, []);

    useEffect(
        () => () => {
            if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
        },
        [preview],
    );

    const openModal = (cat: GroceryCategory | null) => {
        setEditing(cat);
        setName(cat?.name || '');
        setOrder(cat ? String(cat.displayOrder) : '');
        setIsActive(cat?.isActive ?? true);
        setFile(null);
        setPreview(cat?.image?.url);
        modal.onOpen();
    };

    const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (fileRef.current) fileRef.current.value = '';
        if (!f) return;
        if (!f.type.startsWith('image/')) return message.error('Choose an image file.');
        if (f.size > MAX_SIZE) return message.error('Image must be 5MB or smaller.');
        setFile(f);
        setPreview(URL.createObjectURL(f));
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return message.error('Enter a name.');
        if (!editing && !file) return message.error('Choose an image.');
        setSaving(true);
        try {
            if (editing) {
                await updateGroceryCategory(editing._id, { name: name.trim(), displayOrder: order, isActive }, file);
                message.success('Category saved.');
            } else {
                await createGroceryCategory({ name: name.trim(), displayOrder: order, isActive }, file as File);
                message.success('Category added.');
            }
            modal.onClose();
            load();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save.');
        }
        setSaving(false);
    };

    const toggleActive = async (cat: GroceryCategory) => {
        try {
            await updateGroceryCategory(cat._id, { isActive: !cat.isActive });
            message.success(cat.isActive ? 'Hidden from the app.' : 'Shown in the app.');
            load();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to update.');
        }
    };

    const remove = async (cat: GroceryCategory) => {
        const res = await Swal.fire({
            title: `Delete "${cat.name}"?`,
            text: cat.productCount ? `${cat.productCount} product(s) are tagged with it — they stay in their shops but lose this tag.` : 'It disappears from the app.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Delete',
            confirmButtonColor: '#dc2626',
        });
        if (!res.isConfirmed) return;
        try {
            await deleteGroceryCategory(cat._id);
            message.success('Category deleted.');
            load();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to delete.');
        }
    };

    return (
        <div className="panel">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                    <h2 className="text-lg font-semibold">Grocery Categories</h2>
                    <p className="text-sm text-gray-500 mt-1">
                        The "Shop by Category" tiles on the customer's Grocery home. Shopkeepers tag their products with one, and tapping a tile shows those products from nearby shops.
                    </p>
                </div>
                <button className="submit-btn" onClick={() => openModal(null)} data-testid="gc-add">
                    + Add Category
                </button>
            </div>

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">Image</th>
                            <th className="px-4 py-3 text-left">Name</th>
                            <th className="px-4 py-3 text-left">Order</th>
                            <th className="px-4 py-3 text-left">Products</th>
                            <th className="px-4 py-3 text-left">In app</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            [...Array(3)].map((_, i) => (
                                <tr key={i} className="border-b">
                                    <td colSpan={6} className="px-4 py-3">
                                        <div className="h-5 rounded bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ))
                        ) : list.length === 0 ? (
                            <Tableempty length={6} />
                        ) : (
                            list.map((c) => (
                                <tr key={c._id} className="border-b last:border-b-0" data-testid={`gc-row-${c._id}`}>
                                    <td className="px-4 py-3">
                                        <img src={c.image?.url} alt={c.name} className="h-12 w-12 rounded-lg object-cover border border-gray-200" />
                                    </td>
                                    <td className="px-4 py-3 font-medium">{c.name}</td>
                                    <td className="px-4 py-3">{c.displayOrder}</td>
                                    <td className="px-4 py-3">{c.productCount ?? 0}</td>
                                    <td className="px-4 py-3">
                                        <label className="inline-flex items-center cursor-pointer">
                                            <input type="checkbox" checked={c.isActive} onChange={() => toggleActive(c)} />
                                            <span className={`ml-2 px-2 py-1 rounded-md text-xs font-medium ${c.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{c.isActive ? 'Shown' : 'Hidden'}</span>
                                        </label>
                                    </td>
                                    <td className="px-4 py-3 flex items-center gap-3">
                                        <span className="cursor-pointer" onClick={() => openModal(c)} data-testid="gc-edit">
                                            <Edit className="h-5 w-5 text-gray-500" />
                                        </span>
                                        <button type="button" className="text-red-500 text-sm" onClick={() => remove(c)}>
                                            Delete
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <Modal isOpen={modal.isOpen} onOpenChange={modal.onOpenChange} size="lg">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>{editing ? 'Edit Category' : 'Add Category'}</ModalHeader>
                            <ModalBody>
                                <form className="grid gap-4 pb-4" onSubmit={save}>
                                    <div className="input-field">
                                        <label>
                                            Name <span className="text-red-500">*</span>
                                        </label>
                                        <input className="w-full border border-gray-300 rounded-md" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fruits & Veggies" data-testid="gc-name" />
                                    </div>
                                    <div className="input-field">
                                        <label>
                                            Image {!editing && <span className="text-red-500">*</span>} <span className="text-gray-400 font-normal">(square works best, max 5MB)</span>
                                        </label>
                                        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} data-testid="gc-file" />
                                        <div className="flex items-center gap-3">
                                            {preview && <img src={preview} alt="" className="h-16 w-16 rounded-lg object-cover border border-gray-200" />}
                                            <button type="button" className="w-fit px-4 py-2 border border-gray-300 rounded-md text-sm" onClick={() => fileRef.current?.click()}>
                                                {preview ? 'Change image' : 'Choose image'}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="input-field">
                                            <label>Display order</label>
                                            <input type="number" className="w-full border border-gray-300 rounded-md" value={order} onChange={(e) => setOrder(e.target.value)} placeholder="Auto (last)" />
                                        </div>
                                        <div className="input-field flex items-end gap-2 pb-2">
                                            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                                            <label>Show in app</label>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 mt-2">
                                        <button type="button" className="Close-btn" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button className="submit-btn" type="submit" disabled={saving} data-testid="gc-save">
                                            {saving ? 'Saving…' : 'Save'}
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
