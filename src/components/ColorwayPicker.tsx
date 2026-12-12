import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import type { ColorOption } from '../types/plm.ts';
import { colorHex, colorLabel, colorName, splitColorways } from '../lib/colors.ts';

interface ColorwayPickerProps {
  value: string;
  onChange: (value: string) => void;
  colors: ColorOption[];
  placeholder?: string;
  size?: 'sm' | 'xs';
}

/**
 * Type a color and pick it from the company color list. The choice is kept as the usual
 * Colorways text ("NAVY (#1F2A44), WHITE"), so the rest of the portal reads it as before.
 * With no color list yet, any typed color can be added with Enter.
 */
export function ColorwayPicker({ value, onChange, colors, placeholder, size = 'sm' }: ColorwayPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const chosen = splitColorways(value);
  const chosenNames = new Set(chosen.map((c) => colorName(c).toUpperCase()));

  const matches = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = colors.filter((c) => !chosenNames.has(c.Name.toUpperCase()));
    if (!q) return list.slice(0, 50);
    const starts = list.filter((c) => c.Name.toUpperCase().startsWith(q));
    const contains = list.filter((c) => !c.Name.toUpperCase().startsWith(q) && c.Name.toUpperCase().includes(q));
    return starts.concat(contains).slice(0, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, colors, value]);

  const add = (entry: string) => {
    if (!entry || chosenNames.has(colorName(entry).toUpperCase())) return;
    onChange(chosen.concat(entry).join(', '));
    setQuery('');
    setActive(0);
    inputRef.current?.focus();
  };
  const remove = (i: number) => onChange(chosen.filter((_, j) => j !== i).join(', '));
  const freeText = colors.length === 0;

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (matches[active] && query.trim()) add(colorLabel(matches[active]));
      else if (freeText && query.trim()) add(query.trim().replace(/,/g, ' '));
    } else if (e.key === 'Backspace' && !query && chosen.length) remove(chosen.length - 1);
    else if (e.key === 'Escape') setOpen(false);
  };

  const text = size === 'xs' ? 'text-xs' : 'text-sm';
  return (
    <div className="relative">
      <div
        className={`flex flex-wrap items-center gap-1.5 w-full px-2 py-1.5 ${text} bg-white border border-slate-200 rounded-md focus-within:ring-2 focus-within:ring-blue-600/20 focus-within:border-blue-600`}
        onClick={() => inputRef.current?.focus()}
      >
        {chosen.map((c, i) => {
          const hex = colorHex(c);
          return (
            <span key={c + i} className="inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded bg-slate-100 border border-slate-200 text-xs text-slate-800">
              <span className="w-3 h-3 rounded-sm border border-slate-300" style={{ background: hex ?? 'transparent' }} />
              {colorName(c)}
              <button type="button" aria-label={`Remove ${colorName(c)}`} onClick={() => remove(i)} className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKey}
          placeholder={chosen.length ? '' : placeholder ?? 'Type a color…'}
          aria-label="Add a color"
          className="flex-1 min-w-[8rem] px-1 py-0.5 bg-transparent outline-none"
        />
      </div>
      {open && (matches.length > 0 || query.trim()) && (
        <ul role="listbox" className="absolute z-30 mt-1 w-full max-h-60 overflow-auto bg-white border border-slate-200 rounded-md shadow-lg py-1">
          {matches.map((c, i) => (
            <li
              key={c.Name}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); add(colorLabel(c)); }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-2 px-3 py-1.5 ${text} cursor-pointer ${i === active ? 'bg-blue-50 text-blue-900' : 'text-slate-700'}`}
            >
              <span className="w-4 h-4 rounded border border-slate-300 shrink-0" style={{ background: c.Hex || 'transparent' }} />
              <span className="flex-1">{c.Name}</span>
              {c.Hex && <span className="font-mono text-[10px] text-slate-400">{c.Hex}</span>}
            </li>
          ))}
          {matches.length === 0 && query.trim() && (
            <li className="px-3 py-2 text-xs text-slate-500">
              {freeText ? `Press Enter to add "${query.trim()}"` : `"${query.trim()}" is not in the color list. An admin can add it on the Color List page.`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
