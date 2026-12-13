import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from 'framer-motion';

gsap.registerPlugin(ScrollTrigger);

interface AnimatedCounterProps {
  target: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}

export function AnimatedCounter({
  target,
  prefix = '',
  suffix = '',
  duration = 1.4,
  className = '',
}: AnimatedCounterProps) {
  const prefersReducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(0);
  const elRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (prefersReducedMotion || !elRef.current) return;

    const counter = { val: 0 };
    const ctx = gsap.context(() => {
      gsap.to(counter, {
        val: target,
        duration,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: elRef.current,
          start: 'top 88%',
          once: true,
        },
        onUpdate: () => {
          setDisplayValue(Math.round(counter.val));
        },
      });
    }, elRef);

    return () => ctx.revert();
  }, [target, duration, prefersReducedMotion]);

  const shownValue = prefersReducedMotion ? target : displayValue;

  return (
    <span ref={elRef} className={className}>
      <span className="sr-only">
        {prefix}
        {target.toLocaleString('en-IN')}
        {suffix}
      </span>
      <span aria-hidden="true">
        {prefix}
        {shownValue.toLocaleString('en-IN')}
        {suffix}
      </span>
    </span>
  );
}
