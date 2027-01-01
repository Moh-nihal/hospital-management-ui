import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface ExpandableClampTextProps {
    text: string;
    /** Tailwind line-clamp class when collapsed, e.g. `line-clamp-4` or `line-clamp-[10]` */
    lineClampClass: string;
    textClassName?: string;
}

/**
 * Paragraph with line-clamp; shows Read more / Read less only when content actually overflows.
 */
export function ExpandableClampText({ text, lineClampClass, textClassName }: ExpandableClampTextProps) {
    const pRef = useRef<HTMLParagraphElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [hasOverflow, setHasOverflow] = useState(false);

    useLayoutEffect(() => {
        setExpanded(false);
    }, [text]);

    useLayoutEffect(() => {
        const el = pRef.current;
        if (!el || expanded) return;

        const measure = () => {
            if (!pRef.current) return;
            const p = pRef.current;
            if (p.clientHeight < 8) return;
            setHasOverflow(p.scrollHeight > p.clientHeight + 1);
        };

        const raf = requestAnimationFrame(() => {
            requestAnimationFrame(measure);
        });
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        if (ro) ro.observe(el);
        return () => {
            cancelAnimationFrame(raf);
            ro?.disconnect();
        };
    }, [text, expanded]);

    return (
        <div className="relative">
            <p
                ref={pRef}
                className={cn(
                    'text-sm text-foreground/90 leading-relaxed',
                    !expanded && lineClampClass,
                    textClassName,
                )}
            >
                {text}
            </p>
            {hasOverflow && (
                <button
                    type="button"
                    className="text-primary text-xs font-semibold hover:underline mt-1"
                    onClick={() => setExpanded((e) => !e)}
                >
                    {expanded ? 'Read less' : 'Read more'}
                </button>
            )}
        </div>
    );
}
