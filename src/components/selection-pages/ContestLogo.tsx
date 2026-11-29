'use client';
import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { safeUrl } from '@/lib/selection-pages';

export function ContestLogo({ url, institution }: { url?: string; institution: string }) {
  const [failedUrl, setFailedUrl] = useState('');
  return url && safeUrl(url) && failedUrl !== url
    ? <span className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white p-1.5">
      {/* External URLs are intentionally rendered without the server image proxy. */}
      <img ref={node => { if (node?.complete && node.naturalWidth === 0) setFailedUrl(url); }} src={url} alt={`Logo de ${institution || 'instituição'}`} className="h-full w-full object-contain" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />
    </span>
    : <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Building2 className="h-5 w-5" aria-hidden="true" /></span>;
}
