import {
    useEffect,
    useRef,
    useState,
} from 'react';

import {
    AnimatePresence,
    motion,
    useMotionValue,
    useTransform,
    useReducedMotion,
} from 'motion/react';

import {
    App,
    Button,
    Empty,
    Image,
    Progress,
    Segmented,
    Spin,
} from 'antd';

import {
    FiCamera,
    FiChevronLeft,
    FiChevronRight,
    FiImage,
    FiMapPin,
    FiMaximize,
    FiPlus,
    FiStar,
    FiTrash2,
    FiArrowLeft,
    FiArrowRight,
    FiX,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import useRaceGallery from '@/hooks/useRaceGallery';

import '@/styles/race-gallery.css';


// ============================================================
// ANIMATION
// ============================================================

const SWIPE_THRESHOLD = 80;
const SWIPE_VELOCITY = 500;

const springTransition = {
    type: 'spring',
    stiffness: 280,
    damping: 26,
    mass: 0.8,
};

const cardVariants = {
    enter: (direction) => ({
        x: direction > 0 ? 35 : -35,
        scale: 0.94,
        rotate: direction > 0 ? 5 : -5,
        opacity: 0,
    }),

    active: {
        x: 0,
        scale: 1,
        rotate: 0,
        opacity: 1,
    },

    exit: (direction) => ({
        x: direction > 0 ? -420 : 420,
        rotate: direction > 0 ? -22 : 22,
        scale: 0.9,
        opacity: 0,
    }),
};


// ============================================================
// ACTIVE PHOTO CARD
// ============================================================

function ActivePhotoCard({
    photo,
    direction,
    canSwipe,
    onSwipe,
    onPreview,
    coverLabel,
}) {
    const x = useMotionValue(0);

    const rotate = useTransform(
        x,
        [-250, 0, 250],
        [-15, 0, 15],
    );

    const draggingRef = useRef(false);

    const reducedMotion = useReducedMotion();

    function handleDragEnd(event, info) {
        const { offset, velocity } = info;

        const shouldSwipe =
            Math.abs(offset.x) > SWIPE_THRESHOLD
            || Math.abs(velocity.x) > SWIPE_VELOCITY;

        if (shouldSwipe) {
            const swipeDirection =
                Math.abs(offset.x) > SWIPE_THRESHOLD
                    ? offset.x
                    : velocity.x;

            onSwipe(swipeDirection < 0 ? 1 : -1);
        }
    }

    return (
        <motion.div
            className="race-gallery__active-card"
            custom={direction}
            variants={cardVariants}
            initial={reducedMotion ? false : 'enter'}
            animate="active"
            exit={reducedMotion ? undefined : 'exit'}
            transition={
                reducedMotion
                    ? { duration: 0 }
                    : springTransition
            }
        >
            <motion.div
                className="race-gallery__draggable"
                style={{
                    x,
                    rotate: reducedMotion ? 0 : rotate,
                }}
                drag={canSwipe ? 'x' : false}
                dragConstraints={{
                    left: 0,
                    right: 0,
                }}
                dragElastic={0.65}
                dragMomentum={false}
                dragSnapToOrigin
                onDragStart={() => {
                    draggingRef.current = true;
                }}
                onDragEnd={(event, info) => {
                    handleDragEnd(event, info);
                }}
                onPointerDown={() => {
                    draggingRef.current = false;
                }}
                whileTap={
                    reducedMotion
                        ? undefined
                        : { scale: 0.99 }
                }
            >
                <button
                    type="button"
                    className="race-gallery__photo-trigger"
                    onClick={() => {
                        if (!draggingRef.current) {
                            onPreview();
                        }
                    }}
                    aria-label="Open photo"
                >
                    <img
                        src={photo.image_url}
                        alt=""
                        draggable={false}
                        decoding="async"
                    />
                </button>

                {photo.is_cover && (
                    <div className="race-gallery__cover-badge">
                        <FiStar />

                        <span>{coverLabel}</span>
                    </div>
                )}

                <button
                    type="button"
                    className="race-gallery__fullscreen"
                    aria-label="Fullscreen"
                    onClick={onPreview}
                >
                    <FiMaximize />
                </button>
            </motion.div>
        </motion.div>
    );
}


// ============================================================
// BACKGROUND CARD
// ============================================================

function BackgroundPhotoCard({
    photo,
    depth,
}) {
    const reducedMotion = useReducedMotion();

    return (
        <motion.div
            className="race-gallery__background-card"
            initial={false}
            animate={{
                x: depth * 12,
                y: depth * 5,
                rotate: depth * 4,
                scale: 1 - depth * 0.045,
                opacity: 1 - depth * 0.12,
            }}
            transition={
                reducedMotion
                    ? { duration: 0 }
                    : springTransition
            }
            style={{
                zIndex: 3 - depth,
            }}
            aria-hidden="true"
        >
            <img
                src={photo.thumbnail_url}
                alt=""
                draggable={false}
                loading="lazy"
            />
        </motion.div>
    );
}


// ============================================================
// MAIN COMPONENT
// ============================================================

export default function RaceGallery({
    participation,
    editable = false,
    onChange,
}) {
    const { t } = useTranslation();

    const { modal, message } = App.useApp();

    const inputRef = useRef(null);

    const reducedMotion = useReducedMotion();

    const [activeIndex, setActiveIndex] = useState(0);

    const [direction, setDirection] = useState(1);

    const [previewVisible, setPreviewVisible] = useState(false);

    const [previewIndex, setPreviewIndex] = useState(0);

    const {
        photos,
        photosCount,
        markerType,
        maxPhotos,
        canUpload,
        canUsePhotoMarker,
        isBusy,
        isUploading,
        progress,
        totalProgress,
        error,
        uploadErrors,
        clearError,
        uploadPhotos,
        cancelUpload,
        deletePhoto,
        setCover,
        reorderPhotos,
        setMarkerType,
    } = useRaceGallery({
        participation,
        onChange,
    });


    // ========================================================
    // LOCALIZATION
    // ========================================================

    const label = (key, defaultValue, options = {}) => (
        t(`races.gallery.${key}`, {
            defaultValue,
            ...options,
        })
    );


    // ========================================================
    // CURRENT PHOTO
    // ========================================================

    const safeIndex = Math.min(
        activeIndex,
        Math.max(0, photos.length - 1),
    );

    const activePhoto = photos[safeIndex] ?? null;

    const canSwipe = photos.length > 1;


    // ========================================================
    // LIFECYCLE
    // ========================================================

    useEffect(() => {
        setActiveIndex(0);
        setDirection(1);
        setPreviewVisible(false);
        setPreviewIndex(0);
    }, [participation?.id]);


    useEffect(() => {
        setActiveIndex((index) => (
            Math.min(
                index,
                Math.max(0, photos.length - 1),
            )
        ));
    }, [photos.length]);


    useEffect(() => {
        if (!error) {
            return;
        }

        message.error(
            t(`races.gallery.errors.${error.code}`, {
                defaultValue: error.message,
            }),
        );

        clearError();
    }, [
        error,
        message,
        t,
        clearError,
    ]);


    // ========================================================
    // NAVIGATION
    // ========================================================

    function navigate(step) {
        if (photos.length < 2) {
            return;
        }

        setDirection(step);

        setActiveIndex((index) => (
            (index + step + photos.length)
            % photos.length
        ));
    }


    function selectPhoto(index) {
        if (index === safeIndex) {
            return;
        }

        setDirection(
            index > safeIndex ? 1 : -1,
        );

        setActiveIndex(index);
    }


    function openPreview() {
        setPreviewIndex(safeIndex);
        setPreviewVisible(true);
    }


    // ========================================================
    // UPLOAD
    // ========================================================

    async function handleFileChange(event) {
        const files = Array.from(
            event.target.files ?? [],
        );

        event.target.value = '';

        if (!files.length) {
            return;
        }

        const result = await uploadPhotos(files);

        if (!result) {
            return;
        }

        if (result.uploaded > 0) {
            message.success(
                label(
                    'uploadSuccess',
                    'Загружено фотографий: {{count}}',
                    { count: result.uploaded },
                ),
            );
        }

        if (result.skipped > 0) {
            message.warning(
                label(
                    'uploadSkipped',
                    'Пропущено фотографий: {{count}}',
                    { count: result.skipped },
                ),
            );
        }
    }


    // ========================================================
    // DELETE
    // ========================================================

    function handleDelete() {
        if (!activePhoto || isBusy) {
            return;
        }

        const photoId = activePhoto.id;

        modal.confirm({
            title: label(
                'deleteTitle',
                'Удалить фотографию?',
            ),

            content: label(
                'deleteDescription',
                'Восстановить фотографию будет невозможно.',
            ),

            okText: label('delete', 'Удалить'),

            cancelText: label('cancel', 'Отмена'),

            okButtonProps: {
                danger: true,
            },

            centered: true,

            async onOk() {
                const result = await deletePhoto(photoId);

                if (result) {
                    message.success(
                        label(
                            'deleteSuccess',
                            'Фотография удалена',
                        ),
                    );
                }
            },
        });
    }


    // ========================================================
    // COVER
    // ========================================================

    async function handleSetCover() {
        if (
            !activePhoto
            || activePhoto.is_cover
            || isBusy
        ) {
            return;
        }

        const result = await setCover(activePhoto.id);

        if (result) {
            message.success(
                label(
                    'coverSuccess',
                    'Обложка обновлена',
                ),
            );
        }
    }


    // ========================================================
    // REORDER
    // ========================================================

    async function movePhoto(step) {
        if (!activePhoto || isBusy) {
            return;
        }

        const targetIndex = safeIndex + step;

        if (
            targetIndex < 0
            || targetIndex >= photos.length
        ) {
            return;
        }

        const ids = photos.map((photo) => photo.id);

        [
            ids[safeIndex],
            ids[targetIndex],
        ] = [
                ids[targetIndex],
                ids[safeIndex],
            ];

        const result = await reorderPhotos(ids);

        if (result) {
            setDirection(step);
            setActiveIndex(targetIndex);
        }
    }


    // ========================================================
    // BACKGROUND CARDS
    // ========================================================

    const backgroundCards = Array.from(
        {
            length: Math.min(
                2,
                Math.max(0, photos.length - 1),
            ),
        },
        (_, index) => {
            const depth = index + 1;

            const photoIndex =
                (safeIndex + depth) % photos.length;

            return {
                photo: photos[photoIndex],
                depth,
            };
        },
    ).reverse();


    // ========================================================
    // READ-ONLY EMPTY STATE
    // ========================================================

    if (!editable && photos.length === 0) {
        return null;
    }


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <section
            className="race-gallery"
            aria-label={label('title', 'Фотографии')}
        >
            {/* HEADER */}

            <header className="race-gallery__header">
                <div className="race-gallery__heading">
                    <FiCamera />

                    <h3>
                        {label('title', 'Фотографии')}
                    </h3>

                    <span className="race-gallery__count">
                        {editable
                            ? `${photosCount} / ${maxPhotos}`
                            : photosCount}
                    </span>
                </div>

                {editable && (
                    <Button
                        type="text"
                        shape="circle"
                        icon={<FiPlus />}
                        disabled={!canUpload}
                        aria-label={label(
                            'add',
                            'Добавить фотографии',
                        )}
                        onClick={() => inputRef.current?.click()}
                    />
                )}
            </header>


            {/* FILE INPUT */}

            {editable && (
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                    multiple
                    hidden
                    onChange={handleFileChange}
                />
            )}


            {/* PHOTO DECK */}

            {activePhoto ? (
                <>
                    <div className="race-gallery__deck">
                        {backgroundCards.map(
                            ({ photo, depth }) => (
                                <BackgroundPhotoCard
                                    key={photo.id}
                                    photo={photo}
                                    depth={depth}
                                />
                            ),
                        )}

                        <AnimatePresence
                            initial={false}
                            custom={direction}
                            mode="sync"
                        >
                            <ActivePhotoCard
                                key={activePhoto.id}
                                photo={activePhoto}
                                direction={direction}
                                canSwipe={canSwipe}
                                onSwipe={navigate}
                                onPreview={openPreview}
                                coverLabel={label(
                                    'cover',
                                    'Обложка',
                                )}
                            />
                        </AnimatePresence>
                    </div>


                    {/* SLIDER NAVIGATION */}

                    <div className="race-gallery__navigation">
                        <Button
                            type="text"
                            shape="circle"
                            icon={<FiChevronLeft />}
                            disabled={!canSwipe}
                            aria-label={label(
                                'previous',
                                'Предыдущая фотография',
                            )}
                            onClick={() => navigate(-1)}
                        />

                        <div className="race-gallery__pagination">
                            {photos.map((photo, index) => (
                                <button
                                    key={photo.id}
                                    type="button"
                                    className={
                                        'race-gallery__dot'
                                        + (
                                            index === safeIndex
                                                ? ' is-active'
                                                : ''
                                        )
                                    }
                                    aria-label={`${index + 1}`}
                                    aria-current={
                                        index === safeIndex
                                            ? 'true'
                                            : undefined
                                    }
                                    onClick={() => selectPhoto(index)}
                                >
                                    <motion.span
                                        animate={{
                                            width:
                                                index === safeIndex
                                                    ? 22
                                                    : 6,
                                        }}
                                        transition={
                                            reducedMotion
                                                ? { duration: 0 }
                                                : springTransition
                                        }
                                    />
                                </button>
                            ))}
                        </div>

                        <Button
                            type="text"
                            shape="circle"
                            icon={<FiChevronRight />}
                            disabled={!canSwipe}
                            aria-label={label(
                                'next',
                                'Следующая фотография',
                            )}
                            onClick={() => navigate(1)}
                        />
                    </div>


                    {/* PHOTO COUNTER */}

                    <div className="race-gallery__position">
                        {safeIndex + 1} / {photos.length}
                    </div>
                </>
            ) : (
                <button
                    type="button"
                    className="race-gallery__empty"
                    disabled={!canUpload}
                    onClick={() => inputRef.current?.click()}
                >
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={label(
                            'empty',
                            'Добавьте фотографии со старта',
                        )}
                    />

                    <FiPlus />
                </button>
            )}


            {/* EDITING TOOLBAR */}

            {editable && activePhoto && (
                <div className="race-gallery__toolbar">
                    <Button
                        type="text"
                        shape="circle"
                        className={
                            activePhoto.is_cover
                                ? 'race-gallery__star is-active'
                                : 'race-gallery__star'
                        }
                        icon={<FiStar />}
                        disabled={isBusy || activePhoto.is_cover}
                        aria-label={label(
                            'setCover',
                            'Сделать обложкой',
                        )}
                        onClick={handleSetCover}
                    />

                    <Button
                        type="text"
                        shape="circle"
                        icon={<FiArrowLeft />}
                        disabled={isBusy || safeIndex === 0}
                        aria-label={label(
                            'moveLeft',
                            'Переместить влево',
                        )}
                        onClick={() => movePhoto(-1)}
                    />

                    <Button
                        type="text"
                        shape="circle"
                        icon={<FiArrowRight />}
                        disabled={
                            isBusy
                            || safeIndex === photos.length - 1
                        }
                        aria-label={label(
                            'moveRight',
                            'Переместить вправо',
                        )}
                        onClick={() => movePhoto(1)}
                    />

                    <Button
                        type="text"
                        shape="circle"
                        danger
                        icon={<FiTrash2 />}
                        disabled={isBusy}
                        aria-label={label(
                            'delete',
                            'Удалить фотографию',
                        )}
                        onClick={handleDelete}
                    />
                </div>
            )}


            {/* UPLOAD PROGRESS */}

            <AnimatePresence>
                {isUploading && (
                    <motion.div
                        className="race-gallery__upload-progress"
                        initial={{
                            opacity: 0,
                            height: 0,
                        }}
                        animate={{
                            opacity: 1,
                            height: 'auto',
                        }}
                        exit={{
                            opacity: 0,
                            height: 0,
                        }}
                    >
                        <div className="race-gallery__upload-header">
                            <Spin size="small" />

                            <span>
                                {label(
                                    progress.stage,
                                    {
                                        processing: 'Обработка',
                                        uploading: 'Загрузка',
                                        saving: 'Сохранение',
                                    }[progress.stage]
                                    ?? 'Подготовка',
                                )}

                                {' '}

                                {progress.current}
                                {' / '}
                                {progress.total}
                            </span>

                            <Button
                                type="text"
                                shape="circle"
                                icon={<FiX />}
                                aria-label={label(
                                    'cancelUpload',
                                    'Отменить загрузку',
                                )}
                                onClick={cancelUpload}
                            />
                        </div>

                        <Progress
                            percent={totalProgress}
                            size="small"
                            status="active"
                        />

                        {progress.fileName && (
                            <span className="race-gallery__filename">
                                {progress.fileName}
                            </span>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>


            {/* UPLOAD ERRORS */}

            {uploadErrors.length > 0 && (
                <div className="race-gallery__errors">
                    {uploadErrors.map((item, index) => (
                        <div
                            key={`${item.fileName}-${index}`}
                            className="race-gallery__error"
                        >
                            <strong>{item.fileName}</strong>

                            <span>
                                {t(
                                    `races.gallery.errors.${item.code}`,
                                    {
                                        defaultValue: item.message,
                                    },
                                )}
                            </span>
                        </div>
                    ))}
                </div>
            )}


            {/* MAP MARKER SETTINGS */}

            {editable && (
                <div className="race-gallery__marker-settings">
                    <span>
                        {label(
                            'mapDisplay',
                            'Отображение на карте',
                        )}
                    </span>

                    <Segmented
                        value={markerType}
                        disabled={isBusy}
                        onChange={setMarkerType}
                        options={[
                            {
                                value: 'marker',
                                label: (
                                    <span
                                        className="race-gallery__marker-option"
                                        aria-label={label(
                                            'marker',
                                            'Маркер',
                                        )}
                                    >
                                        <FiMapPin />
                                    </span>
                                ),
                            },
                            {
                                value: 'photo',
                                disabled: !canUsePhotoMarker,
                                label: (
                                    <span
                                        className="race-gallery__marker-option"
                                        aria-label={label(
                                            'photo',
                                            'Фото',
                                        )}
                                    >
                                        <FiImage />
                                    </span>
                                ),
                            },
                        ]}
                    />
                </div>
            )}


            {/* FULLSCREEN PREVIEW */}

            <Image.PreviewGroup
                items={photos.map((photo) => photo.image_url)}
                preview={{
                    visible: previewVisible,

                    current: previewIndex,

                    onVisibleChange: setPreviewVisible,

                    onChange: (index) => {
                        setPreviewIndex(index);
                        selectPhoto(index);
                    },
                }}
            />
        </section>
    );
}