
import { useState } from "react";
import { Button, Drawer, Progress } from "antd";
import { useTranslation } from "react-i18next";
import {
    FiArrowLeft,
    FiArrowRight,
    FiCheck,
    FiExternalLink,
    FiLogIn,
    FiSettings,
    FiKey,
    FiCalendar,
    FiClipboard,
    FiShield,
    FiWatch,
} from "react-icons/fi";

import "@/styles/garmin-tutorial.css";

const GARMIN_API_URL =
    "https://connect.garmin.com/app/settings/personalApiToken";

const GARMIN_LOGIN_URL =
    `https://connect.garmin.com/signin/?service=${encodeURIComponent(GARMIN_API_URL)}`;

const GARMIN_DOCS_URL =
    "https://developer.garmin.com/gc-developer-program/personal/personal-api/";

const STEPS = [
    {
        id: "login",
        icon: FiLogIn,
        url: GARMIN_LOGIN_URL,
    },
    {
        id: "settings",
        icon: FiSettings,
        url: GARMIN_API_URL,
    },
    {
        id: "create",
        icon: FiKey,
    },
    {
        id: "expiration",
        icon: FiCalendar,
    },
    {
        id: "save",
        icon: FiClipboard,
    },
];

const EXPIRATION_PERIODS = [
    "30days",
    "90days",
    "180days",
    "1year",
];

export default function GarminKeyTutorial({
    open,
    onClose,
}) {
    const { t } = useTranslation();
    const [activeStep, setActiveStep] = useState(0);

    const step = STEPS[activeStep];
    const StepIcon = step.icon;

    const isFirstStep = activeStep === 0;
    const isLastStep = activeStep === STEPS.length - 1;

    const translationKey = `garminTutorial.steps.${step.id}`;

    const handleNext = () => {
        if (isLastStep) {
            onClose?.();
            return;
        }

        setActiveStep((current) =>
            Math.min(current + 1, STEPS.length - 1)
        );
    };

    const handlePrevious = () => {
        setActiveStep((current) =>
            Math.max(current - 1, 0)
        );
    };

    const handleOpenChange = (isOpen) => {
        if (!isOpen) {
            setActiveStep(0);
        }
    };

    return (
        <Drawer
            open={open}
            onClose={onClose}
            afterOpenChange={handleOpenChange}
            placement="right"
            size="default"
            rootClassName="garmin-tutorial-drawer"
            title={
                <div className="garmin-tutorial-header">
                    <div className="garmin-tutorial-brand-icon">
                        <FiWatch />
                    </div>

                    <div>
                        <div className="garmin-tutorial-brand">
                            Garmin Connect
                        </div>

                        <div className="garmin-tutorial-subtitle">
                            {t("garminTutorial.subtitle")}
                        </div>
                    </div>
                </div>
            }
            footer={
                <div className="garmin-tutorial-navigation">
                    <Button
                        size="large"
                        icon={<FiArrowLeft />}
                        disabled={isFirstStep}
                        onClick={handlePrevious}
                        aria-label={t("garminTutorial.previous")}
                    />

                    <Button
                        type="primary"
                        size="large"
                        className="garmin-tutorial-next"
                        onClick={handleNext}
                    >
                        {t(
                            isLastStep
                                ? "garminTutorial.finish"
                                : "garminTutorial.next"
                        )}

                        {isLastStep
                            ? <FiCheck />
                            : <FiArrowRight />
                        }
                    </Button>
                </div>
            }
        >
            <div className="garmin-tutorial">

                <div className="garmin-tutorial-progress">
                    <Progress
                        percent={
                            ((activeStep + 1) / STEPS.length) * 100
                        }
                        steps={STEPS.length}
                        showInfo={false}
                    />

                    <div className="garmin-tutorial-progress-label">
                        <span>
                            {t("garminTutorial.stepCounter", {
                                current: activeStep + 1,
                                total: STEPS.length,
                            })}
                        </span>

                        <span>
                            {((activeStep + 1) / STEPS.length) * 100}%
                        </span>
                    </div>
                </div>

                <div
                    key={step.id}
                    className="garmin-tutorial-content"
                >
                    <div className="garmin-tutorial-illustration">
                        <StepIcon />
                    </div>

                    <h2 className="garmin-tutorial-title">
                        {t(`${translationKey}.title`)}
                    </h2>

                    <p className="garmin-tutorial-description">
                        {t(`${translationKey}.description`)}
                    </p>

                    {step.url && (
                        <Button
                            block
                            size="large"
                            href={step.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            icon={<FiExternalLink />}
                        >
                            {t(`${translationKey}.action`)}
                        </Button>
                    )}

                    {step.id === "settings" && (
                        <a
                            className="garmin-tutorial-docs"
                            href={GARMIN_DOCS_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {t("garminTutorial.documentation")}
                            <FiExternalLink />
                        </a>
                    )}

                    {step.id === "create" && (
                        <div className="garmin-tutorial-example">
                            <span className="garmin-tutorial-example-label">
                                {t("garminTutorial.buttonExample")}
                            </span>

                            <span className="garmin-tutorial-garmin-button">
                                Create Key
                            </span>
                        </div>
                    )}

                    {step.id === "expiration" && (
                        <div className="garmin-tutorial-periods">
                            {EXPIRATION_PERIODS.map((period) => {
                                const recommended = period === "1year";

                                return (
                                    <div
                                        key={period}
                                        className={
                                            "garmin-tutorial-period" +
                                            (recommended
                                                ? " is-recommended"
                                                : "")
                                        }
                                    >
                                        <span className="garmin-tutorial-radio" />

                                        <span>
                                            {t(
                                                `garminTutorial.periods.${period}`
                                            )}
                                        </span>

                                        {recommended && (
                                            <span className="garmin-tutorial-recommended">
                                                {t("garminTutorial.recommended")}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {step.id === "save" && (
                        <div className="garmin-tutorial-warning">
                            <FiShield />

                            <div>
                                <strong>
                                    {t("garminTutorial.warning.title")}
                                </strong>

                                <p>
                                    {t("garminTutorial.warning.description")}
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </Drawer>
    );
}
