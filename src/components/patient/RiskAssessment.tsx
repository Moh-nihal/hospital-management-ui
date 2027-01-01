import { useId } from 'react';
import { ExpandableClampText } from '@/components/patient/ExpandableClampText';

interface RiskAssessmentProps {
    riskScore?: number;
    riskCategory?: string;
    patientSummary?: string;
}

const CX = 100;
const CY = 78;
const R = 55;
const STROKE = 24;
const NEEDLE_LEN = R * 0.72;

/**
 * Semicircular risk dial (0–100), outer arc on top.
 */
function semicircleGaugePath() {
    return `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;
}

function Needle({ value }: { value: number }) {
    const t = Math.PI * (1 - value / 100);
    const tipX = CX + NEEDLE_LEN * Math.cos(t);
    const tipY = CY - NEEDLE_LEN * Math.sin(t);
    const w = 4;
    const bx1 = CX + w * Math.sin(t);
    const by1 = CY - w * Math.cos(t);
    const bx2 = CX - w * Math.sin(t);
    const by2 = CY + w * Math.cos(t);
    return (
        <polygon
            points={`${bx1},${by1} ${tipX},${tipY} ${bx2},${by2}`}
            fill="hsl(var(--foreground) / 0.92)"
        />
    );
}

function extractCategoryLetter(riskCategory: string): string {
    const match = riskCategory.match(/\b([A-Z])\b/i);
    return match ? match[1].toUpperCase() : riskCategory.charAt(0).toUpperCase();
}

const RiskGauge = ({ riskScore }: { riskScore: number }) => {
    const gradId = `risk-gauge-grad-${useId().replace(/:/g, '')}`;
    return (
        <svg
            viewBox="0 0 200 90"
            className="w-[180px] h-[80px] block text-foreground"
            role="img"
            aria-label={`Risk score ${riskScore} of 100`}
        >
            <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#95e5b9" />
                    <stop offset="33%" stopColor="#e3e8b4" />
                    <stop offset="66%" stopColor="#fed080" />
                    <stop offset="100%" stopColor="#f55f57" />
                </linearGradient>
            </defs>
            <path
                d={semicircleGaugePath()}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={STROKE}
                strokeLinecap="butt"
            />
            <Needle value={riskScore} />
            <circle cx={CX} cy={CY} r={4} fill="hsl(var(--foreground) / 0.92)" />
        </svg>
    );
};

const RiskAssessment = ({
    riskScore = 80,
    riskCategory = 'C : Medium Risk',
    patientSummary = "No AI summary is available for this patient yet."
}: RiskAssessmentProps) => {
    const categoryLetter = extractCategoryLetter(riskCategory);

    return (
        <div className="mx-4 mt-4 bg-white rounded-xl shadow-sm border border-gray-100 flex items-center px-6 py-5 gap-6">
            {/* Gauge + Category */}
            <div className="flex items-center gap-4 shrink-0">
                <div className="flex flex-col items-center">
                    <RiskGauge riskScore={riskScore} />
                    <div className="flex flex-col items-center -mt-2">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Category</span>
                        <span className="text-2xl font-bold text-foreground leading-none mt-0.5">{categoryLetter}</span>
                    </div>
                </div>
                <div className="flex flex-col">
                    <span className="text-sm font-semibold text-foreground">
                        Category {riskCategory}
                    </span>
                    <span className="text-xs text-muted-foreground mt-0.5">
                        Patient status monitored
                    </span>
                </div>
            </div>

            {/* Divider */}
            <div className="w-px h-16 bg-gray-200 shrink-0" />

            {/* AI Summary */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <div className="flex items-center gap-2 mb-2">
                    <span className="inline-block rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white shadow-sm">
                        AI Summary
                    </span>
                </div>
                <div className="relative pr-2 min-w-0">
                    <ExpandableClampText text={patientSummary} lineClampClass="line-clamp-3" />
                </div>
            </div>
        </div>
    );
};

export default RiskAssessment;
