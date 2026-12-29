import { Button, Select, Slider } from 'antd';
import { useTranslation } from 'react-i18next';

const DEFAULT_ORBIT_LAYOUT = { periodPosition: 'classic', periodSize: 100, routeShape: 'oval', routePosition: 50, routeHeight: 100 };

export default function OrbitSettings({ settings, onSettings, disabled }) {
    const { t } = useTranslation();
    return <section className="atlas-recap-panel atlas-orbit-settings">
        <h2>{t('recap.orbit.settings')}</h2>
        <label htmlFor="orbit-period-position">{t('recap.orbit.periodPosition')}</label>
        <Select id="orbit-period-position" aria-label={t('recap.orbit.periodPosition')} value={settings.periodPosition} disabled={disabled} onChange={(periodPosition) => onSettings({ periodPosition })} options={['classic', 'left', 'center', 'right'].map((value) => ({ value, label: t(`recap.orbit.${value}`) }))} />
        <label htmlFor="orbit-period-size">{t('recap.orbit.periodSize', { percent: settings.periodSize })}</label>
        <Slider id="orbit-period-size" aria-label={t('recap.orbit.sizeLabel')} min={20} max={120} step={5} value={settings.periodSize} disabled={disabled} onChange={(periodSize) => onSettings({ periodSize })} />
        <label htmlFor="orbit-route-shape">{t('recap.orbit.routeShape')}</label>
        <Select id="orbit-route-shape" aria-label={t('recap.orbit.routeShape')} value={settings.routeShape} disabled={disabled} onChange={(routeShape) => onSettings({ routeShape })} options={['oval', 'rectangle', 'sides'].map((value) => ({ value, label: t(`recap.orbit.${value}`) }))} />
        <label htmlFor="orbit-route-height">{t('recap.orbit.routeHeight', { percent: settings.routeHeight })}</label>
        <Slider id="orbit-route-height" aria-label={t('recap.orbit.heightLabel')} min={25} max={100} step={5} value={settings.routeHeight} disabled={disabled} onChange={(routeHeight) => onSettings({ routeHeight })} />
        <label htmlFor="orbit-route-position">{t('recap.orbit.routePosition')}</label>
        <Slider id="orbit-route-position" aria-label={t('recap.orbit.routePosition')} min={0} max={100} step={5} value={settings.routePosition} disabled={disabled || settings.routeHeight === 100} onChange={(routePosition) => onSettings({ routePosition })} />
        <p className="atlas-recap-note">{t('recap.orbit.hint')}</p>
        <Button type="text" disabled={disabled} onClick={() => onSettings(DEFAULT_ORBIT_LAYOUT)}>{t('recap.orbit.reset')}</Button>
    </section>;
}
