import { useEffect, useRef, useState } from "react";
const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/**
 * Runs a number up from where it was to `target` over `ms`, easing out.
 * Shows the final value at once for people who prefer less motion.
 */
export function useCountUp(target, ms = 900) {
    const [shown, setShown] = useState(reduced ? target : 0);
    const from = useRef(0);
    useEffect(() => {
        if (reduced)
            return;
        const start = performance.now();
        const origin = from.current;
        let frame = 0;
        const tick = (now) => {
            const t = Math.min(1, (now - start) / ms);
            setShown(origin + (target - origin) * (1 - Math.pow(1 - t, 3)));
            if (t < 1)
                frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            from.current = target;
        };
    }, [target, ms]);
    return reduced ? target : shown;
}
