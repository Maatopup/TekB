'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

type Tone = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: Tone;
}

const ToastContext = createContext<{
  toast: (input: { title: string; description?: string; tone?: Tone }) => void;
} | null>(null);

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: { title: string; description?: string; tone?: Tone }) => {
      counter += 1;
      const id = counter;
      setItems((current) => [...current.slice(-3), { id, tone: input.tone ?? 'info', ...input }]);
      setTimeout(() => dismiss(id), 5200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[200] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6">
        {items.map((item) => {
          const icons = {
            success: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
            error: <XCircle className="h-4 w-4 text-rose-600" />,
            warning: <AlertTriangle className="h-4 w-4 text-amber-600" />,
            info: <Info className="h-4 w-4 text-sky-600" />,
          };
          return (
            <div
              key={item.id}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white px-4 py-3 shadow-lift animate-fade-up',
                item.tone === 'error' ? 'border-rose-200' : 'border-ink-200',
              )}
              role="status"
            >
              <span className="mt-0.5">{icons[item.tone]}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-ink-900">{item.title}</p>
                {item.description ? <p className="mt-0.5 text-[12px] leading-relaxed text-ink-500">{item.description}</p> : null}
              </div>
              <button type="button" onClick={() => dismiss(item.id)} className="text-ink-400 hover:text-ink-700" aria-label="Dismiss">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    return { toast: () => undefined };
  }
  return context;
}
