import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import { Modal, ModalContent, ModalHeader, ModalBody, useDisclosure } from '@nextui-org/react';
import Edit from '../../../../public/assets/APSIcon/Edit';
import Tableempty from '../../Tableempty';
import { getRideFarePlans, upsertRideFarePlan, getCities, getStates } from '../../../services/qdosApi';

type Scope = 'global' | 'state' | 'city';

// how a plan applies: one city, a whole state, or everywhere else (global)
const scopeLabel = (p: any) => (p.city ? `City: ${p.city}` : p.state ? `State: ${p.state}` : 'Global default (all India)');

const VEHICLE_TYPES = ['MOTO', 'AUTO', 'CAR_ECONOMY', 'CAR_AC', 'TEMPO'];
const VEHICLE_TYPE_LABELS: Record<string, string> = {
    MOTO: 'Moto',
    AUTO: 'Auto',
    CAR_ECONOMY: 'Car (Non-AC)',
    CAR_AC: 'Car (AC)',
    TEMPO: 'Tempo (cargo)',
};

const emptyForm = {
    vehicleType: 'MOTO',
    scope: 'global' as Scope,
    city: '',
    state: '',
    baseFare: 0,
    perKmRate: 0,
    perMinuteRate: 0,
    minimumFare: 0,
    bookingFee: 0,
    maxSurgeMultiplier: 2,
    isActive: true,
};

export default function RideFareList() {
    const [list, setList] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [cities, setCities] = useState<any[]>([]);
    const [states, setStates] = useState<any[]>([]);
    const modal = useDisclosure();
    const [formData, setFormData] = useState(emptyForm);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const fetchList = async () => {
        setLoading(true);
        try {
            const res = await getRideFarePlans();
            setList(res?.data || []);
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to fetch ride fare plans.');
        }
        setLoading(false);
    };

    const fetchCities = async () => {
        try {
            // limit past the real ceiling (~4300 for India) -- this dropdown wants
            // every city in one shot, not a page of 10
            const res = await getCities({ limit: 10000 });
            setCities(res?.cities || []);
        } catch {
            // non-critical -- the city select just falls back to "Global default" only
        }
    };

    const fetchStates = async () => {
        try {
            const res = await getStates();
            setStates(res?.data || []);
        } catch {
            // non-critical -- the state select just stays empty
        }
    };

    useEffect(() => {
        fetchList();
        fetchCities();
        fetchStates();
    }, []);

    const openCreateModal = () => {
        setFormData(emptyForm);
        modal.onOpen();
    };

    const openEditModal = (plan: any) => {
        setFormData({
            vehicleType: plan.vehicleType,
            scope: plan.city ? 'city' : plan.state ? 'state' : 'global',
            city: plan.city || '',
            state: plan.state || '',
            baseFare: plan.baseFare || 0,
            perKmRate: plan.perKmRate || 0,
            perMinuteRate: plan.perMinuteRate || 0,
            minimumFare: plan.minimumFare || 0,
            bookingFee: plan.bookingFee || 0,
            maxSurgeMultiplier: plan.maxSurgeMultiplier || 2,
            isActive: plan.isActive ?? true,
        });
        modal.onOpen();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        try {
            if (formData.scope === 'city' && !formData.city) throw { response: { data: { message: 'Pick a city' } } };
            if (formData.scope === 'state' && !formData.state) throw { response: { data: { message: 'Pick a state' } } };
            const { scope, ...rest } = formData;
            await upsertRideFarePlan({
                ...rest,
                city: scope === 'city' ? formData.city : null,
                state: scope === 'state' ? formData.state : null,
            });
            message.success('Ride fare plan saved.');
            modal.onClose();
            fetchList();
        } catch (error: any) {
            message.error(error?.response?.data?.message || 'Failed to save ride fare plan.');
        }
        setIsSubmitting(false);
    };

    return (
        <div className="panel">
            <div className="flex items-center justify-between mb-4">
                <div>
                    <h2 className="text-lg font-semibold">Ride Fare Plans</h2>
                    <p className="text-sm text-gray-500">
                        Per vehicle (bike, auto, car, tempo). For each ride the most specific plan wins: <b>city plan → state plan → global default</b>. The rider earns the full fare.
                    </p>
                </div>
                <button className="submit-btn" onClick={openCreateModal}>
                    + New / Upsert Plan
                </button>
            </div>

            <div className="table-wrapper overflow-x-auto">
                <table className="data-table w-full">
                    <thead>
                        <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left">Vehicle</th>
                            <th className="px-4 py-3 text-left">Applies to</th>
                            <th className="px-4 py-3 text-left">Base Fare</th>
                            <th className="px-4 py-3 text-left">Per Km</th>
                            <th className="px-4 py-3 text-left">Per Min</th>
                            <th className="px-4 py-3 text-left">Min Fare</th>
                            <th className="px-4 py-3 text-left">Platform Fee</th>
                            <th className="px-4 py-3 text-left">Active</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            [...Array(3)].map((_, i) => (
                                <tr key={i} className="border-b">
                                    <td className="px-4 py-3" colSpan={9}>
                                        <div className="w-full rounded h-5 bg-gray-200 animate-pulse" />
                                    </td>
                                </tr>
                            ))
                        ) : list.length === 0 ? (
                            <Tableempty length={9} />
                        ) : (
                            list.map((p: any) => (
                                <tr key={p._id} className="border-b last:border-b-0 hover:shadow-sm">
                                    <td className="px-4 py-3 font-medium">{VEHICLE_TYPE_LABELS[p.vehicleType] || p.vehicleType}</td>
                                    <td className="px-4 py-3 capitalize">{scopeLabel(p)}</td>
                                    <td className="px-4 py-3">{p.baseFare}</td>
                                    <td className="px-4 py-3">{p.perKmRate}</td>
                                    <td className="px-4 py-3">{p.perMinuteRate}</td>
                                    <td className="px-4 py-3">{p.minimumFare}</td>
                                    <td className="px-4 py-3">₹{p.bookingFee || 0}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-1 rounded-md text-xs font-medium ${p.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                                            {p.isActive ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className="cursor-pointer" onClick={() => openEditModal(p)}>
                                            <Edit className="h-5 w-5 text-gray-500" />
                                        </span>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <Modal isOpen={modal.isOpen} onOpenChange={modal.onOpenChange} size="2xl">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Upsert Ride Fare Plan</ModalHeader>
                            <ModalBody>
                                <form className="grid grid-cols-2 gap-4 pb-4" onSubmit={handleSubmit}>
                                    <div className="input-field">
                                        <label>
                                            Vehicle Type <span className="text-red-500">*</span>
                                        </label>
                                        <select
                                            required
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.vehicleType}
                                            onChange={(e) => setFormData({ ...formData, vehicleType: e.target.value })}
                                        >
                                            {VEHICLE_TYPES.map((v) => (
                                                <option key={v} value={v}>
                                                    {VEHICLE_TYPE_LABELS[v] || v}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="input-field">
                                        <label>Applies to</label>
                                        <select
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.scope}
                                            onChange={(e) => setFormData({ ...formData, scope: e.target.value as Scope })}
                                        >
                                            <option value="global">Global default (all India)</option>
                                            <option value="state">A whole state</option>
                                            <option value="city">One city</option>
                                        </select>
                                    </div>
                                    {formData.scope === 'state' && (
                                        <div className="input-field col-span-2">
                                            <label>
                                                State <span className="text-red-500">*</span>
                                            </label>
                                            <select className="w-full border border-gray-300 rounded-md" value={formData.state} onChange={(e) => setFormData({ ...formData, state: e.target.value })}>
                                                <option value="">Select a state…</option>
                                                {states.map((s: any) => (
                                                    // stored lowercase, same as RideFarePlan.state
                                                    <option key={s._id} value={s.name.toLowerCase()}>
                                                        {s.name}
                                                    </option>
                                                ))}
                                            </select>
                                            <p className="text-xs text-gray-400 mt-1">Used for every city in this state that has no plan of its own.</p>
                                        </div>
                                    )}
                                    {formData.scope === 'city' && (
                                    <div className="input-field col-span-2">
                                        <label>
                                            City <span className="text-red-500">*</span>
                                        </label>
                                        <select className="w-full border border-gray-300 rounded-md" value={formData.city} onChange={(e) => setFormData({ ...formData, city: e.target.value })}>
                                            <option value="">Select a city…</option>
                                            {cities.map((c: any) => (
                                                // value is lowercased to match what the backend actually stores
                                                // (RideFarePlan.city is always trim+lowercase — see
                                                // upsertRideFarePlan in services/admin/rideFare.service.js),
                                                // so editing an existing plan pre-selects the right option
                                                <option key={c._id} value={c.name.toLowerCase()}>
                                                    {c.name}
                                                    {c.stateId?.name ? ` (${c.stateId.name})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-xs text-gray-400 mt-1">
                                            Sourced from <a href="/qdos/locations" className="underline">Locations</a> — a plan only ever applies to rides whose pickup point falls inside that city's zone.
                                        </p>
                                    </div>
                                    )}
                                    <div className="input-field">
                                        <label>Base Fare</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.baseFare}
                                            onChange={(e) => setFormData({ ...formData, baseFare: Number(e.target.value) })}
                                        />
                                    </div>
                                    <div className="input-field">
                                        <label>Per Km Rate</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.perKmRate}
                                            onChange={(e) => setFormData({ ...formData, perKmRate: Number(e.target.value) })}
                                        />
                                    </div>
                                    <div className="input-field">
                                        <label>Per Minute Rate</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.perMinuteRate}
                                            onChange={(e) => setFormData({ ...formData, perMinuteRate: Number(e.target.value) })}
                                        />
                                    </div>
                                    <div className="input-field">
                                        <label>Minimum Fare</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.minimumFare}
                                            onChange={(e) => setFormData({ ...formData, minimumFare: Number(e.target.value) })}
                                        />
                                    </div>
                                    <div className="input-field">
                                        <label>Platform Fee (₹, flat per ride)</label>
                                        <input
                                            type="number"
                                            className="w-full border border-gray-300 rounded-md"
                                            value={formData.bookingFee}
                                            onChange={(e) => setFormData({ ...formData, bookingFee: Number(e.target.value) })}
                                        />
                                        <p className="text-xs text-gray-400 mt-1">Added on top of base/distance/time for every ride of this vehicle type — shown to the rider/user in the fare breakdown.</p>
                                    </div>
                                    <div className="input-field">
                                        <label>Max Surge Multiplier (legacy, unused)</label>
                                        <input
                                            type="number"
                                            disabled
                                            className="w-full border border-gray-200 rounded-md bg-gray-50 text-gray-400"
                                            value={formData.maxSurgeMultiplier}
                                            onChange={(e) => setFormData({ ...formData, maxSurgeMultiplier: Number(e.target.value) })}
                                        />
                                        <p className="text-xs text-gray-400 mt-1">
                                            No longer read for pricing — the surge cap is now configured on the{' '}
                                            <a href="/qdos/delivery-surge" className="underline">
                                                Delivery Surge
                                            </a>{' '}
                                            page, shared by both delivery and rides.
                                        </p>
                                    </div>
                                    <div className="input-field flex items-center gap-2">
                                        <input type="checkbox" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} />
                                        <label>Active</label>
                                    </div>
                                    <div className="flex justify-start gap-2 mt-2 col-span-2">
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
        </div>
    );
}
