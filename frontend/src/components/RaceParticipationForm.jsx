
import { useEffect } from 'react';
import {
    Button,
    Collapse,
    DatePicker,
    Form,
    Input,
} from 'antd';
import { FiCheck, FiX } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';

import RaceSelector from '@/components/RaceSelector';
import RaceStatusSelector from '@/components/RaceStatusSelector';
import DurationInput from '@/components/DurationInput';
import DistanceSelector from '@/components/DistanceSelector';

const INITIAL_VALUES = {
    race: null,
    status: 'planned',
    date: null,
    distance_meters: null,
    target_time_seconds: null,
    finish_time_seconds: null,
    bib_number: '',
    result_url: '',
    comment: '',
};

function getInitialValues(participation) {
    if (!participation) {
        return { ...INITIAL_VALUES };
    }

    return {
        ...INITIAL_VALUES,

        race:
            participation.race_details?.id
            ?? participation.race
            ?? null,

        status: participation.status,

        date: participation.date
            ? dayjs(participation.date)
            : null,

        distance_meters:
            participation.distance_meters != null
                ? Number(participation.distance_meters)
                : null,

        target_time_seconds:
            participation.target_time_seconds ?? null,

        finish_time_seconds:
            participation.finish_time_seconds ?? null,

        bib_number: participation.bib_number ?? '',
        result_url: participation.result_url ?? '',
        comment: participation.comment ?? '',
    };
}

export default function RaceParticipationForm({
    participation = null,
    isSaving = false,
    onSubmit,
    onCancel,
    onCreateRace,
    createdRace = null,
}) {
    const { t } = useTranslation();
    const [form] = Form.useForm();

    const status =
        Form.useWatch('status', form) || 'planned';

    const isWishlist = status === 'wishlist';
    const isFinished = status === 'finished';

    const showTarget = [
        'wishlist',
        'planned',
        'finished',
    ].includes(status);

    useEffect(() => {
        form.resetFields();

        form.setFieldsValue(
            getInitialValues(participation),
        );
    }, [form, participation]);

    useEffect(() => {
        if (createdRace?.id) {
            form.setFieldValue('race', createdRace.id);
        }
    }, [form, createdRace]);

    const requiredRule = {
        required: true,
        message: t('errors.required'),
    };

    const handleSubmit = async (values) => {
        const payload = {
            race: values.race,
            status: values.status,

            date: values.date
                ? values.date.format('YYYY-MM-DD')
                : null,

            distance_meters:
                values.distance_meters != null
                    ? Number(
                        values.distance_meters,
                    ).toFixed(3)
                    : null,

            target_time_seconds:
                form.getFieldValue(
                    'target_time_seconds',
                ) || null,

            finish_time_seconds:
                values.status === 'finished'
                    ? values.finish_time_seconds || null
                    : null,

            bib_number:
                values.bib_number?.trim() || '',

            result_url:
                values.result_url?.trim() || '',

            comment:
                values.comment?.trim() || '',
        };

        // Preserve the edition unless the race or year changes.

        if (participation) {
            const originalRace =
                participation.race_details?.id
                ?? participation.race;

            const originalYear =
                participation.edition_details?.year
                ?? (
                    participation.date
                        ? Number(participation.date.slice(0, 4))
                        : null
                );

            const selectedYear = values.date
                ? values.date.year()
                : null;

            if (
                originalRace !== values.race ||
                originalYear !== selectedYear
            ) {
                payload.edition = null;
            }
        }

        try {
            await onSubmit?.(payload);
        } catch (error) {
            const data = error.response?.data;

            if (
                !data ||
                typeof data !== 'object' ||
                Array.isArray(data)
            ) {
                return;
            }

            const fieldErrors = Object.entries(data)
                .filter(([field]) =>
                    Object.hasOwn(INITIAL_VALUES, field),
                )
                .map(([field, messages]) => ({
                    name: field,
                    errors: Array.isArray(messages)
                        ? messages.map(String)
                        : [String(messages)],
                }));

            form.setFields(fieldErrors);
        }
    };

    return (
        <Form
            form={form}
            layout="vertical"
            initialValues={INITIAL_VALUES}
            onFinish={handleSubmit}
            disabled={isSaving}
            requiredMark={false}
            className="atlas-participation-form"
        >
            {/* Race */}

            <Form.Item
                name="race"
                label={t('races.race')}
                rules={[requiredRule]}
            >
                <RaceSelector
                    disabled={isSaving}
                    onCreateRace={onCreateRace}
                />
            </Form.Item>

            {/* Status */}

            <Form.Item
                name="status"
                label={t('races.participationStatus')}
                rules={[requiredRule]}
            >
                <RaceStatusSelector
                    disabled={isSaving}
                />
            </Form.Item>

            {/* Date and distance */}

            <div className="atlas-participation-form__row">
                <Form.Item
                    name="date"
                    label={t('races.date')}
                    rules={
                        isWishlist
                            ? []
                            : [requiredRule]
                    }
                >
                    <DatePicker
                        format="DD.MM.YYYY"
                        style={{ width: '100%' }}
                    />
                </Form.Item>

                <Form.Item
                    name="distance_meters"
                    label={t('races.distance')}
                    rules={[
                        ...(
                            isWishlist
                                ? []
                                : [requiredRule]
                        ),
                        {
                            type: 'number',
                            min: 0.001,
                            max: 9999999.999,
                            message: t(
                                'races.invalidDistance',
                            ),
                        },
                    ]}
                >
                    <DistanceSelector
                        disabled={isSaving}
                    />
                </Form.Item>
            </div>

            {/* Target time */}

            {showTarget && (
                <Form.Item
                    name="target_time_seconds"
                    label={t('races.targetTime')}
                >
                    <DurationInput
                        disabled={isSaving}
                    />
                </Form.Item>
            )}

            {/* Finish time */}

            {isFinished && (
                <Form.Item
                    name="finish_time_seconds"
                    label={t('races.result')}
                >
                    <DurationInput
                        disabled={isSaving}
                    />
                </Form.Item>
            )}

            {/* Additional information */}

            <Collapse
                ghost
                items={[
                    {
                        key: 'additional',
                        label: t('races.additional'),
                        forceRender: true,
                        children: (
                            <>
                                <Form.Item
                                    name="bib_number"
                                    label={t('races.bibNumber')}
                                >
                                    <Input />
                                </Form.Item>

                                <Form.Item
                                    name="result_url"
                                    label={t('races.resultUrl')}
                                    rules={[
                                        {
                                            type: 'url',
                                            message: t(
                                                'races.invalidUrl',
                                            ),
                                        },
                                    ]}
                                >
                                    <Input
                                        placeholder="https://"
                                    />
                                </Form.Item>

                                <Form.Item
                                    name="comment"
                                    label={t('races.comment')}
                                >
                                    <Input.TextArea
                                        autoSize={{
                                            minRows: 2,
                                            maxRows: 5,
                                        }}
                                    />
                                </Form.Item>
                            </>
                        ),
                    },
                ]}
            />

            {/* Actions */}

            <div className="atlas-participation-form__actions">
                <Button
                    type="default"
                    icon={<FiX size={22} />}
                    onClick={onCancel}
                    disabled={isSaving}
                    aria-label={t('actions.cancel')}
                />

                <Button
                    type="primary"
                    htmlType="submit"
                    icon={<FiCheck size={22} />}
                    loading={isSaving}
                    aria-label={t('actions.save')}
                />
            </div>
        </Form>
    );
}
