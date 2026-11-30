import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Clock, MapPin, Search, Stethoscope, UserRound, X } from 'lucide-react';
import type { EnrichedRecord, RecentSearchItem } from '../types/directory';
import { buildSearchSuggestions, type SearchSuggestion } from '../utils/search';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitQuery: (query: string) => void;
  onSelectRecord: (recordId: string) => void;
  onSelectSpecialty: (specialty: string) => void;
  onSelectArea: (areaId: string) => void;
  records: EnrichedRecord[];
  recentSearches: RecentSearchItem[];
  onClearRecentSearches?: () => void;
  size?: 'hero' | 'compact';
  placeholder?: string;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  value,
  onChange,
  onSubmitQuery,
  onSelectRecord,
  onSelectSpecialty,
  onSelectArea,
  records,
  recentSearches,
  onClearRecentSearches,
  size = 'hero',
  placeholder = 'ابحث عن طبيب أو اختصاص أو عيادة أو منطقة...',
}) => {
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const suggestions = useMemo(() => {
    if (!focused || value.trim().length < 2) return [];
    return buildSearchSuggestions(records, value, 10);
  }, [focused, value, records]);

  const showRecent = focused && value.trim().length < 2 && recentSearches.length > 0;
  const showDropdown = suggestions.length > 0 || showRecent;

  // Reset highlighted keyboard index whenever suggestions change
  useEffect(() => {
    setActiveIndex(-1);
  }, [value, focused]);

  // Dismiss dropdown reliably on outside pointerdown (avoids onBlur race conditions on mobile Safari/Chrome)
  useEffect(() => {
    if (!focused) return;
    const handlePointerDownOutside = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [focused]);

  const closeAndBlur = () => {
    setFocused(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && activeIndex < suggestions.length) {
      handleSuggestionSelect(suggestions[activeIndex]);
      return;
    }
    closeAndBlur();
    onSubmitQuery(value.trim());
  };

  const handleSuggestionSelect = (s: SearchSuggestion) => {
    closeAndBlur();
    if (s.type === 'record' && s.recordId) {
      onSelectRecord(s.recordId);
    } else if (s.type === 'specialty' && s.specialty) {
      onSelectSpecialty(s.specialty);
    } else if (s.type === 'area' && s.areaId) {
      onSelectArea(s.areaId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setFocused(false);
      setActiveIndex(-1);
      return;
    }
    if (!showDropdown || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} role="search" aria-label="البحث في دليل عيادات البصرة">
        <div
          className={`flex items-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border transition-colors ${
            focused
              ? 'border-[#0D9488] ring-4 ring-[#0D9488]/15'
              : 'border-[#E9EFF4] dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
          } ${size === 'hero' ? 'p-2 sm:p-2.5 shadow-sm' : 'p-1.5'}`}
        >
          <div className="flex items-center justify-center pr-2.5 text-[#0D9488] shrink-0">
            <Search className={size === 'hero' ? 'w-5 h-5' : 'w-4 h-4'} />
          </div>

          <input
            ref={inputRef}
            type="search"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            aria-controls={showDropdown ? listboxId : undefined}
            aria-activedescendant={
              activeIndex >= 0 && suggestions[activeIndex]
                ? `${listboxId}-opt-${activeIndex}`
                : undefined
            }
            value={value}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              onChange(e.target.value);
              if (!focused) setFocused(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            className={`w-full min-w-0 bg-transparent text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none ${
              size === 'hero' ? 'text-sm sm:text-base py-2' : 'text-sm py-1.5'
            }`}
          />

          {value && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                inputRef.current?.focus();
              }}
              aria-label="مسح نص البحث"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 hover:text-[#102A43] dark:hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="submit"
            className={`rounded-xl bg-[#102A43] dark:bg-[#0D9488] font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 ${
              size === 'hero' ? 'px-5 py-2.5 text-sm' : 'px-4 py-2 text-xs'
            }`}
          >
            بحث
          </button>
        </div>
      </form>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="اقتراحات البحث"
          className="absolute right-0 left-0 top-full mt-2 z-50 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 shadow-2xl overflow-hidden text-right"
        >
          {showRecent ? (
            <div className="p-3">
              <div className="flex items-center justify-between px-2 pb-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  عمليات البحث الأخيرة
                </span>
                {onClearRecentSearches && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onClearRecentSearches}
                    className="text-xs font-medium text-slate-500 hover:text-[#102A43] dark:hover:text-white"
                  >
                    مسح السجل
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {recentSearches.slice(0, 6).map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(item.query);
                      closeAndBlur();
                      onSubmitQuery(item.query);
                    }}
                    className="w-full min-h-[42px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-right text-sm text-[#1E293B] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors"
                  >
                    <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{item.query}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-[min(26rem,58vh)] overflow-y-auto overscroll-contain">
              {suggestions.map((s, idx) => {
                const isHighlighted = idx === activeIndex;
                const uniqueKey =
                  s.type === 'record' && s.recordId
                    ? `rec_${s.recordId}`
                    : s.type === 'specialty' && s.specialty
                      ? `spec_${s.specialty}`
                      : `area_${s.areaId ?? idx}`;
                return (
                  <button
                    key={uniqueKey}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSuggestionSelect(s)}
                    className={`w-full min-h-[54px] flex items-center gap-3 px-3.5 sm:px-4 py-3 text-right transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-[#0D9488]/10 dark:bg-slate-800'
                        : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/80 active:bg-[#0D9488]/15'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        s.type === 'record'
                          ? 'bg-[#102A43]/6 dark:bg-slate-800 border-[#E9EFF4] dark:border-slate-700 text-[#102A43] dark:text-[#5EEAD4]'
                          : 'bg-[#0D9488]/10 border-[#0D9488]/20 text-[#0D9488] dark:text-[#5EEAD4]'
                      }`}
                    >
                      {s.type === 'area' ? (
                        <MapPin className="w-4 h-4" />
                      ) : s.type === 'specialty' ? (
                        <Stethoscope className="w-4 h-4" />
                      ) : (
                        <UserRound className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#102A43] dark:text-white leading-snug break-words">
                          {s.label}
                        </span>
                        {s.type === 'record' && (
                          <span className="hidden sm:inline-block shrink-0 text-[11px] font-semibold text-[#0D9488] dark:text-[#5EEAD4]">
                            فتح الملف
                          </span>
                        )}
                      </div>
                      {s.sublabel && (
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                          {s.sublabel}
                        </div>
                      )}
                    </div>

                    <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  closeAndBlur();
                  onSubmitQuery(value.trim());
                }}
                className="w-full min-h-[44px] px-4 py-2.5 text-center text-xs font-bold text-[#0D9488] dark:text-[#5EEAD4] bg-[#F8FAFC] dark:bg-slate-800/70 hover:bg-[#E9EFF4]/70 dark:hover:bg-slate-800 transition-colors"
              >
                عرض جميع نتائج البحث عن «{value.trim()}»
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
