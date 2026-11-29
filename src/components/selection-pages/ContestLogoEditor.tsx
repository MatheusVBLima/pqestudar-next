'use client';
import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from './SelectionFields';
import { ContestLogo } from './ContestLogo';

export function ContestLogoEditor({ url, institution, index, onChange, onBusyChange }: { url: string; institution: string; index: number; onChange: (url: string) => void; onBusyChange: (busy: boolean) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setError('');
    const extension = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string,string>)[file.type];
    if (!extension || file.size > 2 * 1024 * 1024) { setError('Use PNG, JPEG ou WebP com até 2 MB.'); return; }
    setUploading(true); onBusyChange(true);
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const path = `${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('selection-logos').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      onChange(supabase.storage.from('selection-logos').getPublicUrl(path).data.publicUrl);
    } catch { setError('Não foi possível enviar a logo. Confira o arquivo, sua conexão e a permissão de administrador.'); }
    finally { setUploading(false); onBusyChange(false); }
  }
  return <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
    <div className="flex items-center gap-3"><ContestLogo url={url} institution={institution} /><div><p className="text-sm font-semibold">Logo da instituição</p><p className="text-xs text-muted-foreground">Opcional. Cole uma URL ou envie uma imagem.</p></div></div>
    <Field path={`contests.${index}.logoUrl`} label="URL da logo"><Input type="url" value={url} placeholder="https://…" maxLength={8000} onChange={event => { setError(''); onChange(event.target.value); }} /></Field>
    <label className="block space-y-2 text-sm"><span>Enviar logo (PNG, JPEG ou WebP, até 2 MB)</span><Input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} /></label>
    {uploading && <p role="status" className="text-sm">Enviando logo…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {url && <Button type="button" variant="outline" disabled={uploading} onClick={() => onChange('')}>Remover logo</Button>}
    <p className="text-xs text-muted-foreground">Salve a página para aplicar a logo. Sem imagem válida, será usado o ícone padrão.</p>
  </div>;
}
