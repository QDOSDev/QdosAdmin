import React from 'react';

// Opening/closing times are stored as text. The partner apps save 12-hour
// "10:23 AM" (restaurants) or "09:00 AM" (shops); a few old records are
// 24-hour "09:00". This reads any of those into the browser's time picker
// and always saves back 12-hour AM/PM, so the apps keep reading it.

// "10:23 AM" | "9:05 pm" | "09:00" | "21:30" → "HH:mm" (or '' if unreadable)
export const toInputTime = (value?: string | null): string => {
    const m = String(value || '')
        .trim()
        .match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
    if (!m) return '';
    let h = Number(m[1]);
    const min = Number(m[2]);
    const ap = m[3]?.toUpperCase();
    if (min > 59 || h > 23) return '';
    if (ap) {
        if (h < 1 || h > 12) return '';
        if (ap === 'AM' && h === 12) h = 0;
        if (ap === 'PM' && h !== 12) h += 12;
    }
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

// "HH:mm" → "h:mm AM" (or "hh:mm AM" when padHour)
export const fromInputTime = (hhmm: string, padHour = false): string => {
    const [hs, ms] = hhmm.split(':');
    const h = Number(hs);
    if (!Number.isFinite(h) || ms === undefined) return '';
    const ap = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${padHour ? String(h12).padStart(2, '0') : h12}:${ms} ${ap}`;
};

type Props = {
    value: string;
    onChange: (value: string) => void;
    // shops store "09:00 AM", restaurants "9:00 AM"
    padHour?: boolean;
    className?: string;
};

export default function TimePicker({ value, onChange, padHour = false, className }: Props) {
    const inputValue = toInputTime(value);
    // stored text we can't read (typo'd old data) — show it so the admin knows
    // what's there before picking a new time
    const unreadable = !!value && !inputValue;

    return (
        <div>
            <input type="time" className={className || 'w-full border border-gray-300 rounded-md'} value={inputValue} onChange={(e) => onChange(e.target.value ? fromInputTime(e.target.value, padHour) : '')} />
            {unreadable && <div className="text-xs text-amber-600 mt-1">Currently saved as "{value}" — pick a time to fix it.</div>}
        </div>
    );
}
