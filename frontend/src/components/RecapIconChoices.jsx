import { Button } from 'antd';

export default function RecapIconChoices({ label, value, options, onChange, disabled }) {
    return <div className="atlas-recap-icon-field">
        <span className="atlas-recap-choice-label">{label}</span>
        <div className="atlas-recap-icon-choices" role="group" aria-label={label}>
            {options.map(({ value: option, label: name, icon }) => <Button key={option} icon={icon} aria-label={name} aria-pressed={value === option} disabled={disabled} onClick={() => onChange(option)} />)}
        </div>
    </div>;
}

export function RecapPositionIcon({ position }) {
    const x = position === 'left' ? 3 : position === 'right' ? 15 : 9;
    const y = position === 'classic' ? 10 : 4;
    return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="3" stroke="currentColor" opacity=".4" /><path d={`M${x} ${y}h6m-6 3h6`} stroke="currentColor" strokeWidth="2" /></svg>;
}

export function RecapShapeIcon({ shape }) {
    return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        {shape === 'oval' ? <ellipse cx="12" cy="12" rx="8" ry="10" /> : shape === 'rectangle' ? <rect x="3" y="4" width="18" height="16" rx="2" /> : <><rect x="2" y="3" width="5" height="18" rx="1" /><rect x="17" y="3" width="5" height="18" rx="1" /></>}
    </svg>;
}
