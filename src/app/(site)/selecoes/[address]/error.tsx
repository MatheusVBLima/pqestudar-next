'use client';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }: { reset: () => void }) { return <div className="space-y-4 p-8 text-center"><p role="alert">Não foi possível carregar esta seleção.</p><Button onClick={reset}>Tentar novamente</Button></div>; }
