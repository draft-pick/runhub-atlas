import { useEffect, useRef } from 'react';
import { Alert, Button, Select, Slider, Spin } from 'antd';
import { FiImage, FiX } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

export default function RouteDnaSettings({ photo, silhouette, settings, onSettings, onPhoto, onRemove, processing, stage, onCancel, error, disabled, noRoutes }) {
    const { t } = useTranslation();
    const input = useRef(null), preview = useRef(null);
    useEffect(() => {
        if (!silhouette || !preview.current) return;
        const canvas = preview.current, ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const source = silhouette.portrait;
        const scale = Math.min((canvas.width - 24) / source.width, (canvas.height - 24) / source.height);
        ctx.drawImage(source, (canvas.width - source.width * scale) / 2, (canvas.height - source.height * scale) / 2, source.width * scale, source.height * scale);
        ctx.globalCompositeOperation = 'source-over';
    }, [silhouette, settings.color]);
    return (
        <section className="atlas-recap-panel atlas-route-dna-settings" aria-label={t('recap.dna.settings')}>
            <h2>{t('recap.dna.settings')}</h2>
            <p className="atlas-recap-note">{t('recap.dna.photoHint')}</p>
            <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" aria-label={t('recap.dna.photo')} disabled={disabled || processing} onChange={(event) => {
                const file = event.target.files?.[0]; event.target.value = ''; if (file) onPhoto(file);
            }} />
            <Button className="atlas-dna-photo" icon={<FiImage />} loading={processing} disabled={disabled} onClick={() => input.current?.click()}>{t(photo ? 'recap.dna.replacePhoto' : 'recap.dna.photo')}</Button>
            {processing && <div className="atlas-route-dna-progress" role="status"><Spin size="small" /><span>{t(stage === 'processing' ? 'recap.dna.processing' : 'recap.dna.loadingModel')}</span><Button type="text" icon={<FiX />} onClick={onCancel}>{t('recap.cancel')}</Button></div>}
            {photo && <span className="atlas-recap-background-name">{photo.name}</span>}
            {silhouette && <div className="atlas-route-dna-mask"><canvas ref={preview} width={240} height={320} role="img" aria-label={t('recap.dna.maskPreview')} /></div>}
            {error && <Alert showIcon type="warning" title={t(`recap.dna.errors.${error}`, { defaultValue: t('recap.dna.errors.DNA_PROCESSING_FAILED') })} />}
            {noRoutes && <Alert showIcon type="info" title={t('recap.dna.noRoutes')} />}
            {photo && <>
                <div className="atlas-recap-field"><label htmlFor="dna-edge">{t('recap.dna.edge')}</label>
                <Slider id="dna-edge" min={0.3} max={0.75} step={0.05} value={settings.threshold} disabled={disabled || processing} onChange={(threshold) => onSettings({ threshold })} /></div>
                <Button className="atlas-dna-remove" aria-label={t('recap.dna.removePhoto')} type="text" icon={<FiX />} disabled={disabled || processing} onClick={onRemove}>{t('recap.dna.removePhoto')}</Button>
            </>}
            <div className="atlas-recap-field"><label htmlFor="dna-density">{t('recap.dna.density')}</label>
            <Slider id="dna-density" min={1} max={5} step={1} value={settings.density} disabled={disabled || processing} onChange={(density) => onSettings({ density })} /></div>
            <div className="atlas-recap-field"><label htmlFor="dna-width">{t('recap.dna.lineWidth')}</label>
            <Slider id="dna-width" min={0.7} max={4} step={0.1} value={settings.lineWidth} disabled={disabled || processing} onChange={(lineWidth) => onSettings({ lineWidth })} /></div>
            <div className="atlas-recap-field"><label htmlFor="dna-glow">{t('recap.dna.glow')}</label>
            <Slider id="dna-glow" min={0} max={1} step={0.1} value={settings.glow} disabled={disabled || processing} onChange={(glow) => onSettings({ glow })} /></div>
            <Select className="atlas-dna-color" aria-label={t('recap.dna.color')} value={settings.color} disabled={disabled || processing} onChange={(color) => onSettings({ color })} options={[
                { value: '#BDF550', label: t('recap.dna.lime') }, { value: '#F4F6F8', label: t('recap.dna.white') }, { value: '#67E8F9', label: t('recap.dna.cyan') },
            ]} />
            <p className="atlas-recap-note">{t('recap.dna.privacy')}</p>
        </section>
    );
}
