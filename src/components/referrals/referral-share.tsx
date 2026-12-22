'use client';

import { useState } from 'react';
import { Check, Copy, Share2, MessageCircle } from 'lucide-react';
import { copyToClipboard } from '@/lib/client';
import { useToast } from '@/components/toast';

export function ReferralShare({ link, code, brandName }: { link: string; code: string; brandName: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);

  async function copy(value: string, kind: 'link' | 'code') {
    await copyToClipboard(value);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1600);
  }

  async function share() {
    const text = `Buy data, airtime, electricity and TV at the best rates on ${brandName}. Use my code ${code} to get started.`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `Join me on ${brandName}`, text, url: link });
      } catch {
        /* cancelled */
      }
      return;
    }
    await copy(link, 'link');
    toast({ title: 'Link copied', description: 'Share it with friends to start earning.', tone: 'success' });
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] p-2 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/80">{link}</span>
        <button
          type="button"
          onClick={() => copy(link, 'link')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-900"
        >
          {copied === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => copy(code, 'code')} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-white/15">
          {copied === 'code' ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          Code {code}
        </button>
        <button type="button" onClick={share} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-white/15">
          <Share2 className="h-3.5 w-3.5" /> Share
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`Buy data, airtime, electricity and TV at the best rates on ${brandName}. Use my code ${code}: ${link}`)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-2 text-[11.5px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
        >
          <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
        </a>
      </div>
    </div>
  );
}
