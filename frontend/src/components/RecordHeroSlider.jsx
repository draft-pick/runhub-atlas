
import { useEffect, useRef } from 'react';
import { Carousel } from 'antd';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import RecordHeroCard from '@/components/RecordHeroCard';


export default function RecordHeroSlider({
    items = [],
    activeIndex = 0,
    onChange,
}) {
    const { t } = useTranslation();

    const carouselRef = useRef(null);
    const currentIndexRef = useRef(0);

    const hasMultipleRecords = items.length > 1;


    useEffect(() => {
        if (
            activeIndex >= 0 &&
            activeIndex < items.length &&
            currentIndexRef.current !== activeIndex
        ) {
            carouselRef.current?.goTo(activeIndex);
        }
    }, [activeIndex, items.length]);


    function handleAfterChange(index) {
        currentIndexRef.current = index;

        onChange?.(index);
    }


    function handlePrevious() {
        carouselRef.current?.prev();
    }


    function handleNext() {
        carouselRef.current?.next();
    }


    function handleSelect(index) {
        carouselRef.current?.goTo(index);
    }


    if (!items.length) {
        return null;
    }


    return (
        <section
            className="atlas-record-slider"
            aria-label={t('records.personalRecords')}
        >

            <div className="atlas-record-slider-content">

                <Carousel
                    ref={carouselRef}
                    dots={false}
                    arrows={false}
                    infinite={hasMultipleRecords}
                    autoplay={false}
                    draggable={hasMultipleRecords}
                    swipe={hasMultipleRecords}
                    speed={250}
                    slidesToShow={1}
                    slidesToScroll={1}
                    afterChange={handleAfterChange}
                >
                    {items.map((item) => (
                        <div
                            key={item.id}
                            className="atlas-record-slide"
                        >
                            <RecordHeroCard item={item} />
                        </div>
                    ))}
                </Carousel>

                {hasMultipleRecords && (
                    <>
                        <button
                            type="button"
                            className="
                                atlas-record-slider-arrow
                                atlas-record-slider-arrow-prev
                            "
                            onClick={handlePrevious}
                            aria-label={t('records.previous')}
                        >
                            <FiChevronLeft />
                        </button>

                        <button
                            type="button"
                            className="
                                atlas-record-slider-arrow
                                atlas-record-slider-arrow-next
                            "
                            onClick={handleNext}
                            aria-label={t('records.next')}
                        >
                            <FiChevronRight />
                        </button>
                    </>
                )}

            </div>


            {hasMultipleRecords && (
                <div className="atlas-record-slider-pagination">

                    {items.map((item, index) => (
                        <button
                            key={item.id}
                            type="button"
                            className={[
                                'atlas-record-slider-dot',
                                index === activeIndex
                                    ? 'is-active'
                                    : '',
                            ].filter(Boolean).join(' ')}
                            onClick={() => handleSelect(index)}
                            aria-label={t(
                                `records.distances.${item.id}`,
                                {
                                    defaultValue: item.label,
                                },
                            )}
                            aria-current={
                                index === activeIndex
                                    ? 'true'
                                    : undefined
                            }
                        >
                            <span />
                        </button>
                    ))}

                </div>
            )}

        </section>
    );
}
