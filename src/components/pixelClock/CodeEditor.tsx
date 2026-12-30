'use client';

import { forwardRef, useImperativeHandle, useRef } from 'react';
import { MAX_CODE } from '@/lib/pixelClock/clock';

const LINE = 24;          // px, = leading-6
export interface CodeEditorHandle { goToLine: (line: number) => void }

/** iPad keyboards type curly quotes. Python wants straight ones. */
const straight = (text: string) => text.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/\u00a0/g, ' ');
const KEYS = [':', '(', ')', '[', ']', '"', '=', '_', '#', '<', '>', '+', '-', '*', '/'];

interface Props { value: string | null; badLine?: number; onChange: (code: string) => void; onRun: () => void; onSave: () => void }

/** A plain text box with line numbers, and the Python keys that are hard to find on an iPad. */
export const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor({ value, badLine, onChange, onRun, onSave }, ref) {
  const box = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    goToLine: (line) => {
      const el = box.current;
      if (!el) return;
      const lines = el.value.split('\n');
      const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
      el.scrollIntoView({ block: 'center' });
      el.focus({ preventScroll: true });
      el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
      el.scrollTop = Math.max(0, (line - 6) * LINE);
      el.scrollLeft = 0;
    },
  }), []);

  /** Types text where the cursor is. execCommand keeps UNDO working. */
  const insert = (text: string) => {
    const el = box.current;
    if (!el || value === null) return;
    el.focus({ preventScroll: true });
    if (document.execCommand('insertText', false, text)) return;
    el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
    onChange(el.value);
  };
  const outdent = () => {
    const el = box.current;
    if (!el || value === null) return;
    const { selectionStart: at, value: text } = el;
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const spaces = text.slice(start, start + 4).match(/^ */)![0].length;
    if (!spaces) return;
    onChange(text.slice(0, start) + text.slice(start + spaces));
    requestAnimationFrame(() => el.setSelectionRange(Math.max(start, at - spaces), Math.max(start, at - spaces)));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key === 'Enter') { event.preventDefault(); onRun(); return; }
    if (command && event.key.toLowerCase() === 's') { event.preventDefault(); onSave(); return; }
    if (event.key === 'Tab') { event.preventDefault(); if (event.shiftKey) outdent(); else insert('    '); return; }
    if (event.key === 'Enter' && !command && !event.nativeEvent.isComposing) {
      // The next line starts where this one does, and 4 further after a ":".
      const el = event.currentTarget;
      const before = el.value.slice(el.value.lastIndexOf('\n', el.selectionStart - 1) + 1, el.selectionStart);
      event.preventDefault();
      insert(`\n${before.match(/^ */)![0]}${/:\s*$/.test(before) ? '    ' : ''}`);
    }
  };

  const count = (value ?? '').split('\n').length;
  const hold = (event: React.MouseEvent) => event.preventDefault();          // the keyboard stays open
  const key = 'shrink-0 h-11 min-w-10 px-2 bg-[#2a2f38] text-white font-mono text-lg border-2 border-black';
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto pb-2" onMouseDown={hold}>
        <button type="button" className={`${key} !font-pixel !text-[9px]`} aria-label="4 spaces in" onClick={() => insert('    ')}>IN →</button>
        <button type="button" className={`${key} !font-pixel !text-[9px]`} aria-label="4 spaces out" onClick={outdent}>← OUT</button>
        {KEYS.map((k) => <button key={k} type="button" className={key} aria-label={`Type ${k}`} onClick={() => insert(k)}>{k}</button>)}
      </div>
      <div className="flex border-4 border-pixel-shadow bg-[#0d1117] h-[440px] lg:h-[560px]">
        <div ref={gutter} aria-hidden className="select-none overflow-hidden py-3 px-2 text-right font-mono text-sm leading-6 text-gray-500 bg-[#0a0d12] min-w-[3rem]">
          {Array.from({ length: count }, (_, i) => <div key={i} className={i + 1 === badLine ? 'bg-[#B3261E] text-white -mx-2 px-2' : ''}>{i + 1}</div>)}
        </div>
        <label htmlFor="my-app-code" className="sr-only">Your app&apos;s Python code</label>
        <textarea
          id="my-app-code" ref={box} data-testid="my-app-editor"
          value={value ?? 'Loading...'} readOnly={value === null} maxLength={MAX_CODE}
          onChange={(event) => onChange(straight(event.target.value))}
          onKeyDown={onKeyDown}
          onScroll={(event) => { if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop; }}
          spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off" wrap="off"
          className="flex-1 min-w-0 resize-none bg-transparent text-[#e6edf3] font-mono text-base leading-6 p-3 outline-none overflow-auto"
        />
      </div>
    </div>
  );
});
