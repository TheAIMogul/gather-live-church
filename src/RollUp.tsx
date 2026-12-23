import { useLayoutEffect, useRef } from 'react';
import type { Paragraph } from './captions';

/**
 * Captions that hold still. The newest line is always the bottom line, and when it fills up everything
 * slides up by exactly one line. Words never change size or hop sideways while people are reading them.
 */
export function RollUp({ paragraphs, lang, size }: { paragraphs: Paragraph[]; lang: string; size?: number }) {
  const space = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ element: HTMLElement; fromBottom: number } | null>(null);

  // Show a whole number of lines, so a line is never cut in half at the top edge.
  useLayoutEffect(() => {
    const fit = () => {
      if (!space.current || !frame.current || !body.current) return;
      const line = parseFloat(getComputedStyle(body.current).lineHeight);
      if (line > 0) frame.current.style.height = `${Math.max(1, Math.floor((space.current.clientHeight + 1) / line)) * line}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(space.current!);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [size]);

  // The text is anchored at the bottom, so a new line moves the rest up at once. Turn that jump into a short slide.
  useLayoutEffect(() => {
    const element = body.current;
    if (!element) return;
    const distance = (paragraph: HTMLElement) => element.offsetHeight - paragraph.offsetTop;
    const last = anchor.current;
    if (last && last.element.isConnected && last.element.parentElement === element) {
      const shift = distance(last.element) - last.fromBottom;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (shift > 1 && !calm) element.animate([{ transform: `translateY(${shift}px)` }, { transform: 'translateY(0)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)', composite: 'add' });
    }
    const newest = element.lastElementChild as HTMLElement | null;
    anchor.current = newest && { element: newest, fromBottom: distance(newest) };
  });

  return <div ref={space} className="roll-space"><div ref={frame} className="roll"><div ref={body} className="roll-body" lang={lang} aria-live="polite">
    {paragraphs.map((paragraph, index) => {
      const words = paragraph.text.split(' ');
      return <p key={paragraph.key} className={index < paragraphs.length - 1 ? 'past' : ''}>{words.map((word, at) => <span key={at}>{word}{at < words.length - 1 ? ' ' : ''}</span>)}</p>;
    })}
  </div></div></div>;
}
