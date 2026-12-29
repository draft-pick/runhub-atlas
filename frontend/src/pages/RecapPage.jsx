import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Progress, Select, Slider, Spin } from 'antd';
import { FiArrowLeft, FiDownload, FiPause, FiPlay, FiRefreshCw, FiX, FiImage, FiSliders, FiCalendar, FiCircle, FiUser } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import RecapIconChoices from '@/components/RecapIconChoices';
import OrbitSettings from '@/components/OrbitSettings';
import RouteDnaSettings from '@/components/RouteDnaSettings';
import { segmentAthlete } from '@/recap/silhouette/client';
import { createSilhouette } from '@/recap/silhouette/mask';
import recordsApi from '@/api/records';
import { createRecapRenderer } from '@/recap/index';
import { loadRecapFonts } from '@/recap/renderer';
import { loadBackgroundImage } from '@/recap/background';
import { exportPoster } from '@/recap/export/png';
import { exportWebp } from '@/recap/export/webp';
import { exportMp4, supportsMp4 } from '@/recap/export/mp4';
import '@/styles/recap.css';

export default function RecapPage() {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const now = new Date();
    const [mobilePanel, setMobilePanel] = useState(null);
    const lastTool = useRef(null);
    const toggleMobilePanel = (panel) => setMobilePanel((value) => value === panel ? null : panel);
    const closeMobilePanel = () => { setMobilePanel(null); lastTool.current?.focus(); };
    const [period, setPeriod] = useState('year');
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [duration, setDuration] = useState(8);
    const [revision, setRevision] = useState(0);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [playing, setPlaying] = useState(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const [position, setPosition] = useState(0);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const [mp4Supported, setMp4Supported] = useState(null);
    const [result, setResult] = useState(null);
    const [backgroundImage, setBackgroundImage] = useState(null);
    const [backgroundDim, setBackgroundDim] = useState(0.55);
    const [backgroundLoading, setBackgroundLoading] = useState(false);
    const [backgroundError, setBackgroundError] = useState(null);
    const [exportFormat, setExportFormat] = useState(null);
    const backgroundRequest = useRef(0);
    const backgroundInput = useRef(null);
    const [templateId, setTemplateId] = useState('orbit');
    const [orbitLayout, setOrbitLayout] = useState({ periodPosition: 'classic', periodSize: 100, routeShape: 'oval', routePosition: 50, routeHeight: 100 });
    const [dnaPhoto, setDnaPhoto] = useState(null);
    const [dnaProcessing, setDnaProcessing] = useState(false);
    const [dnaStage, setDnaStage] = useState('loading');
    const [dnaError, setDnaError] = useState(null);
    const [dnaSettings, setDnaSettings] = useState({ threshold: 0.5, density: 2, lineWidth: 2, glow: 0.35, color: '#BDF550' });
    const dnaController = useRef(null);
    const silhouette = useMemo(() => {
        try { return createSilhouette(dnaPhoto, dnaSettings.threshold); } catch { return null; }
    }, [dnaPhoto, dnaSettings.threshold]);
    const dnaReady = templateId !== 'route-dna' || Boolean(silhouette && data?.route_count > 0);
    const renderOptions = useMemo(() => ({
        templateId, duration, locale: i18n.resolvedLanguage || i18n.language,
        backgroundImage: backgroundImage?.canvas, backgroundDim, silhouette, orbitLayout,
        dnaDensity: dnaSettings.density, dnaLineWidth: dnaSettings.lineWidth, dnaGlow: dnaSettings.glow, dnaColor: dnaSettings.color,
    }), [templateId, duration, i18n.resolvedLanguage, i18n.language, backgroundImage, backgroundDim, silhouette, orbitLayout, dnaSettings.density, dnaSettings.lineWidth, dnaSettings.glow, dnaSettings.color]);
    const canvas = useRef(null);
    const renderer = useRef(null);
    const time = useRef(0);
    const exportController = useRef(null);
    const mounted = useRef(true);
    const locale = i18n.resolvedLanguage || i18n.language;

    useEffect(() => {
        mounted.current = true;
        supportsMp4().then((supported) => { if (mounted.current) setMp4Supported(supported); }).catch(() => { if (mounted.current) setMp4Supported(false); });
        return () => { mounted.current = false; exportController.current?.abort(); dnaController.current?.abort(); };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            setLoading(true); setError(null); setResult(null);
            try {
                const response = await recordsApi.getRecap({ period, year, ...(period === 'month' ? { month } : {}) }, controller.signal);
                if (controller.signal.aborted) return;
                time.current = 0; setPosition(0); setData(response);
            } catch (error) { if (!controller.signal.aborted) setError(error); }
            finally { if (!controller.signal.aborted) setLoading(false); }
        }
        load();
        return () => controller.abort();
    }, [period, year, month, revision]);

    useEffect(() => {
        if (!data?.activity_count || loading || busy) return;
        let cancelled = false, frame;
        let start, lastUpdate = 0, lastDraw = -Infinity;
        async function begin() {
            await loadRecapFonts();
            if (cancelled || !canvas.current) return;
            const instance = createRecapRenderer(data, { ...renderOptions, cacheScale: 0.5 });
            renderer.current = instance;
            time.current %= duration;
            instance.render(canvas.current, time.current);
            if (!playing) return;
            const offset = time.current;
            function tick(now) {
                if (cancelled) return;
                start ??= now;
                time.current = ((now - start) / 1000 + offset) % duration;
                if (!document.hidden && now - lastDraw >= 1000 / 30) { instance.render(canvas.current, time.current); lastDraw = now; }
                if (now - lastUpdate > 160) { setPosition(time.current); lastUpdate = now; }
                frame = requestAnimationFrame(tick);
            }
            frame = requestAnimationFrame(tick);
        }
        begin().catch((error) => { if (!cancelled) setError(error); });
        return () => {
            cancelled = true; cancelAnimationFrame(frame);
            renderer.current?.dispose(); renderer.current = null;
        };
    }, [data, loading, duration, playing, busy, renderOptions]);

    useEffect(() => () => {
        if (backgroundImage) backgroundImage.canvas.width = backgroundImage.canvas.height = 1;
    }, [backgroundImage]);

    useEffect(() => () => {
        if (silhouette) {
            silhouette.canvas.width = silhouette.canvas.height = 1;
            silhouette.outline.width = silhouette.outline.height = 1;
            silhouette.portrait.width = silhouette.portrait.height = 1;
        }
    }, [silhouette]);

    useEffect(() => () => {
        if (dnaPhoto?.source) dnaPhoto.source.width = dnaPhoto.source.height = 1;
    }, [dnaPhoto]);

    async function chooseAthlete(file) {
        dnaController.current?.abort();
        const controller = new AbortController(); dnaController.current = controller;
        setDnaProcessing(true); setDnaError(null); setDnaStage('loading'); setResult(null);
        try {
            const photo = await segmentAthlete(file, { signal: controller.signal, onStage: (stage) => { if (mounted.current && !controller.signal.aborted) setDnaStage(stage); } });
            if (mounted.current && !controller.signal.aborted) { setDnaPhoto({ ...photo, name: file.name }); time.current = 0; setPosition(0); }
            else if (photo.source) photo.source.width = photo.source.height = 1;
        } catch (error) {
            if (mounted.current && error.name !== 'AbortError') setDnaError(error.message);
        } finally { if (mounted.current && dnaController.current === controller) setDnaProcessing(false); }
    }

    async function chooseBackground(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        const request = ++backgroundRequest.current;
        setBackgroundLoading(true); setBackgroundError(null);
        try {
            const image = await loadBackgroundImage(file);
            if (!mounted.current || request !== backgroundRequest.current) {
                image.width = image.height = 1; return;
            }
            setBackgroundImage({ canvas: image, name: file.name }); setResult(null);
        } catch (error) {
            if (mounted.current && request === backgroundRequest.current) setBackgroundError(error.message);
        } finally {
            if (mounted.current && request === backgroundRequest.current) setBackgroundLoading(false);
        }
    }

    useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url); }, [result]);

    async function generate(format) {
        if (!data?.activity_count || busy || backgroundLoading || dnaProcessing || !dnaReady) return;
        const controller = new AbortController(); exportController.current = controller;
        setBusy(true); setExportFormat(format); setPlaying(false); setError(null); setProgress(0); setResult(null);
        let instance;
        try {
            await loadRecapFonts();
            controller.signal.throwIfAborted();
            instance = createRecapRenderer(data, renderOptions);
            const options = { signal: controller.signal, onProgress: (value) => { if (mounted.current) setProgress(Math.round(value * 100)); } };
            const blob = await (format === 'png' ? exportPoster(instance, options) : format === 'webp' ? exportWebp(instance, options) : exportMp4(instance, options));
            controller.signal.throwIfAborted();
            if (mounted.current) setResult({
                url: URL.createObjectURL(blob), size: blob.size,
                filename: `atlas-recap-${templateId === 'route-dna' ? 'route-dna-' : ''}${year}${period === 'month' ? `-${String(month).padStart(2, '0')}` : ''}.${format}`,
            });
        } catch (error) { if (error.name !== 'AbortError' && mounted.current) setError(error); }
        finally { instance?.dispose(); if (mounted.current) setBusy(false); exportController.current = null; }
    }

    useEffect(() => {
        if (!mobilePanel) return;
        const onEscape = (event) => {
            if (event.key === 'Escape') { setMobilePanel(null); lastTool.current?.focus(); }
        };
        document.addEventListener('keydown', onEscape);
        return () => document.removeEventListener('keydown', onEscape);
    }, [mobilePanel]);

    const years = [...new Set([now.getFullYear(), year, ...(data?.available_years || [])])].sort((a, b) => b - a);
    const months = Array.from({ length: 12 }, (_, index) => ({ value: index + 1, label: new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2026, index, 1)) }));

    return (
        <section className="atlas-recap-page">
            <header className="atlas-recap-header">
                <Button type="text" icon={<FiArrowLeft />} onClick={() => navigate('/records')} aria-label={t('recap.back')} />
                <div><span className="atlas-recap-eyebrow">RUNHUB ATLAS</span><h1>Atlas Recap</h1><p>{t('recap.subtitle')}</p></div>
            </header>
            <nav className="atlas-recap-mobile-tools" aria-label={t('recap.editor.tools')}>
                {[
                    ['period', FiCalendar, 'recap.periodTitle'], ['background', FiImage, 'recap.background'],
                    ['settings', FiSliders, 'recap.editor.settings'], ['export', FiDownload, 'recap.export'],
                ].map(([panel, Icon, label]) => <Button key={panel} className={`atlas-recap-tool atlas-recap-tool-${panel}`} icon={<Icon />} aria-label={t(label)} aria-expanded={mobilePanel === panel} aria-controls="recap-editor-controls" disabled={busy && panel !== 'export'} onClick={(event) => {
                    lastTool.current = event.currentTarget;
                    toggleMobilePanel(panel);
                    if (panel === 'background' && !backgroundImage) backgroundInput.current?.click();
                }} />)}
            </nav>
            <div className="atlas-recap-layout">
                <div className="atlas-recap-preview-column">
                    <div className="atlas-recap-poster" aria-busy={loading}>
                        {loading ? <Spin size="large" /> : data?.activity_count ? (
                            <canvas ref={canvas} width={540} height={960} role="img" aria-label={t('recap.previewLabel', { count: data.activity_count })} />
                        ) : <Empty description={t('recap.empty')} />}
                        {busy && <div className="atlas-recap-encoding"><Spin /><strong>{progress}%</strong><span>{t(exportFormat === 'png' ? 'recap.savingImage' : 'recap.encoding')}</span></div>}
                    </div>
                    {data?.activity_count > 0 && !loading && (
                        <div className="atlas-recap-playback">
                            <Button type="text" icon={playing ? <FiPause /> : <FiPlay />} disabled={busy} onClick={() => setPlaying(!playing)} aria-label={t(playing ? 'recap.pause' : 'recap.play')} />
                            <Slider min={0} max={duration - 1 / 30} step={1 / 30} value={position} disabled={busy} tooltip={{ formatter: (value) => `${value?.toFixed(1)} s` }} onChange={(value) => {
                                setPlaying(false); time.current = value; setPosition(value); renderer.current?.render(canvas.current, value);
                            }} />
                            <span>{duration} s</span>
                        </div>
                    )}
                </div>
                <aside id="recap-editor-controls" className={`atlas-recap-controls${mobilePanel ? ' is-open' : ''}`} data-panel={mobilePanel || ''}>
                    <Button className="atlas-recap-panel-close" type="text" icon={<FiX />} aria-label={t('recap.editor.close')} onClick={closeMobilePanel} />
                    <div className="atlas-recap-template-picker">
                        <RecapIconChoices label={t('recap.template')} value={templateId} disabled={busy || dnaProcessing} options={[{ value: 'orbit', label: 'Orbit', icon: <FiCircle /> }, { value: 'route-dna', label: 'Route DNA', icon: <FiUser /> }]} onChange={(value) => { setTemplateId(value); setResult(null); setError(null); time.current = 0; setPosition(0); }} />
                    </div>
                    {templateId === 'orbit' && <OrbitSettings settings={orbitLayout} disabled={busy} onSettings={(patch) => { setOrbitLayout((value) => ({ ...value, ...patch })); setResult(null); }} />}
                    {templateId === 'route-dna' && <RouteDnaSettings photo={dnaPhoto} silhouette={silhouette} settings={dnaSettings}
                        onSettings={(patch) => { setDnaSettings((value) => ({ ...value, ...patch })); setResult(null); }}
                        onPhoto={chooseAthlete} onRemove={() => { setDnaPhoto(null); setDnaError(null); setResult(null); }}
                        processing={dnaProcessing} stage={dnaStage} onCancel={() => dnaController.current?.abort()}
                        error={dnaError || (dnaPhoto && !silhouette ? 'DNA_NO_MASK' : null)} disabled={busy} noRoutes={data && !loading && data.route_count === 0} />}

                    <div className="atlas-recap-panel atlas-recap-period-panel">
                        <h2>{t('recap.periodTitle')}</h2>
                        <div className="atlas-recap-periods" role="group" aria-label={t('recap.periodTitle')}>
                            {['month', 'year'].map((value) => <Button key={value} type={period === value ? 'primary' : 'default'} disabled={busy} onClick={() => setPeriod(value)} aria-pressed={period === value}>{t(`recap.${value}`)}</Button>)}
                        </div>
                        <div className="atlas-recap-selects">
                            <Select aria-label={t('recap.year')} value={year} disabled={busy} options={years.map((value) => ({ value, label: value }))} onChange={setYear} />
                            {period === 'month' && <Select aria-label={t('recap.month')} value={month} disabled={busy} options={months} onChange={setMonth} />}
                        </div>
                        <Button className="atlas-recap-refresh" aria-label={t('recap.refresh')} type="text" icon={<FiRefreshCw />} onClick={() => setRevision((value) => value + 1)} disabled={busy || loading}>{t('recap.refresh')}</Button>
                        {data && !loading && <p className="atlas-recap-note">{t('recap.dataSummary', { count: data.activity_count, routes: data.route_count })}</p>}
                        {data?.pending_tracks > 0 && <Alert type="info" showIcon title={t('recap.pending', { count: data.pending_tracks })} />}
                    </div>
                    <div className="atlas-recap-panel atlas-recap-background-panel">
                        <h2>{t('recap.background')}</h2>
                        <input ref={backgroundInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" hidden aria-label={t('recap.chooseBackground')} onChange={chooseBackground} disabled={busy || backgroundLoading} />
                        <Button icon={<FiImage />} loading={backgroundLoading} disabled={busy} onClick={() => backgroundInput.current?.click()}>{t(backgroundImage ? 'recap.replaceBackground' : 'recap.chooseBackground')}</Button>
                        {backgroundImage && <>
                            <span className="atlas-recap-background-name">{backgroundImage.name}</span>
                            <label htmlFor="recap-background-dim">{t('recap.backgroundDim', { percent: Math.round(backgroundDim * 100) })}</label>
                            <Slider id="recap-background-dim" min={0} max={0.9} step={0.05} value={backgroundDim} disabled={busy} onChange={(value) => { setBackgroundDim(value); setResult(null); }} />
                            <Button type="text" icon={<FiX />} disabled={busy || backgroundLoading} onClick={() => { backgroundRequest.current++; setBackgroundImage(null); setBackgroundError(null); setResult(null); }}>{t('recap.removeBackground')}</Button>
                        </>}
                        <p className="atlas-recap-note">{t('recap.backgroundHint')}</p>
                        {backgroundError && <Alert type="error" showIcon title={t(backgroundError === 'BACKGROUND_SIZE' ? 'recap.backgroundSize' : backgroundError === 'BACKGROUND_TYPE' ? 'recap.backgroundType' : 'recap.backgroundDecode')} />}
                    </div>
                    <div className="atlas-recap-duration">
                        <label htmlFor="recap-duration">{t('recap.duration', { seconds: duration })}</label>
                        <Slider id="recap-duration" min={6} max={12} step={1} value={duration} disabled={busy} onChange={(value) => { setDuration(value); setResult(null); }} />
                    </div>
                    <div className="atlas-recap-panel atlas-recap-export-panel">
                        <h2>{t('recap.export')}</h2>
                        <p className="atlas-recap-spec">1080 × 1920 · 30 FPS · 9:16</p>
                        <Button type="primary" icon={<FiDownload />} block disabled={busy || backgroundLoading || dnaProcessing || !dnaReady || loading || !data?.activity_count || !mp4Supported} aria-label="MP4 · H.264" onClick={() => generate('mp4')}><span className="atlas-recap-export-long">MP4 · H.264</span><span className="atlas-recap-export-short" aria-hidden="true">MP4</span></Button>
                        <Button icon={<FiImage />} block disabled={busy || backgroundLoading || dnaProcessing || !dnaReady || loading || !data?.activity_count} aria-label={t('recap.saveImage')} onClick={() => generate('png')}><span className="atlas-recap-export-long">{t('recap.saveImage')}</span><span className="atlas-recap-export-short" aria-hidden="true">PNG</span></Button>
                        <Button icon={<FiDownload />} block disabled={busy || backgroundLoading || dnaProcessing || !dnaReady || loading || !data?.activity_count} aria-label="Animated WebP" onClick={() => generate('webp')}><span className="atlas-recap-export-long">Animated WebP</span><span className="atlas-recap-export-short" aria-hidden="true">WebP</span></Button>
                        {mp4Supported === false && <p className="atlas-recap-note">{t('recap.noMp4')}</p>}
                        {busy && <><Progress percent={progress} showInfo={false} /><Button block icon={<FiX />} onClick={() => exportController.current?.abort()}>{t('recap.cancel')}</Button></>}
                        {result && <div className="atlas-recap-result"><a href={result.url} download={result.filename}><FiDownload /> {t('recap.download')}</a><span>{(result.size / 1024 / 1024).toFixed(2)} MB</span>{result.size > 5 * 1024 * 1024 && <p>{t('recap.largeFile')}</p>}</div>}
                        <p className="atlas-recap-note">{t('recap.localExport')}</p>
                    </div>
                    {error && <Alert type="error" showIcon title={t('recap.error')} description={error.message === 'H264_UNSUPPORTED' ? t('recap.noMp4') : undefined} />}
                </aside>
            </div>
        </section>
    );
}
