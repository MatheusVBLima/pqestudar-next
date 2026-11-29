"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hand, Maximize, Minus, Mouse, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

const WIDTH = 640;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 2;
const clamp = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

export function EmailPreviewCanvas({ html }: { html: string }) {
  const [mode, setMode] = useState<"canvas" | "scroll">("canvas");

  return (
    <div data-no-drag-scroll className="overflow-hidden rounded-2xl border bg-background">
      <CanvasView html={html} mode={mode} onModeChange={setMode} />
    </div>
  );
}

function ScrollPreview({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const containScroll = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    doc.documentElement.style.overscrollBehavior = "none";
    if (doc.body) doc.body.style.overscrollBehavior = "none";
  }, []);
  useEffect(() => { containScroll(); }, [html, containScroll]);
  return <iframe ref={frame} title="Prévia do e-mail com rolagem" srcDoc={html} sandbox="allow-same-origin" onLoad={containScroll} className="block h-[600px] min-w-0 w-full border-0 bg-white" />;
}

function CanvasView({ html, mode, onModeChange }: { html: string; mode: "canvas" | "scroll"; onModeChange: (mode: "canvas" | "scroll") => void }) {
  const viewport = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [height, setHeight] = useState(600);
  const [view, setView] = useState({ x: 24, y: 24, zoom: 1 });
  const initialized = useRef(false);

  const fit = () => {
    const el = viewport.current;
    if (!el) return;
    const zoom = clamp(Math.min((el.clientWidth - 48) / WIDTH, (el.clientHeight - 48) / height, 1));
    setView({ zoom, x: (el.clientWidth - WIDTH * zoom) / 2, y: (el.clientHeight - height * zoom) / 2 });
  };

  const zoomAt = (factor: number, x: number, y: number) => {
    setView((old) => {
      const zoom = clamp(old.zoom * factor);
      return { zoom, x: x - (x - old.x) * zoom / old.zoom, y: y - (y - old.y) * zoom / old.zoom };
    });
  };
  const zoomCenter = (factor: number) => {
    const el = viewport.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.03 : 0.002)), event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { el.removeEventListener("wheel", wheel); observer.current?.disconnect(); };
  }, []);

  const measureEmail = useCallback(() => {
    observer.current?.disconnect();
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    // Measure natural content height, so shorter edits can shrink the artboard too.
    doc.documentElement.style.height = "auto";
    doc.documentElement.style.minHeight = "0";
    const measure = () => {
      const contentHeight = Math.max(100, Math.ceil(doc.body.getBoundingClientRect().height + (parseFloat(getComputedStyle(doc.body).marginTop) || 0) + (parseFloat(getComputedStyle(doc.body).marginBottom) || 0)), doc.body.scrollHeight);
      setHeight(contentHeight);
      const el = viewport.current;
      if (el && !initialized.current) {
        initialized.current = true;
        const zoom = clamp(Math.min(1, (el.clientWidth - 48) / WIDTH));
        setView({ zoom, x: (el.clientWidth - WIDTH * zoom) / 2, y: 24 });
      }
    };
    observer.current = new ResizeObserver(measure);
    observer.current.observe(doc.body);
    measure();
  }, []);

  // The initial srcDoc can finish loading before React hydrates the iframe.
  useEffect(() => { measureEmail(); }, [html, measureEmail]);

  return (
    <div>
      <div className="flex h-14 items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-3" aria-label="Controles da prévia" data-preview-toolbar>
        <div role="group" aria-label="Modo de visualização" className="flex items-center gap-1 rounded-xl bg-muted/60 p-1">
          <Button type="button" variant="ghost" size="icon" aria-label="Canvas" title="Canvas: arraste para mover" aria-pressed={mode === "canvas"} onClick={() => onModeChange("canvas")} className="h-8 w-8 rounded-lg text-muted-foreground transition-colors aria-pressed:bg-primary/15 aria-pressed:text-primary aria-pressed:shadow-sm"><Hand className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Rolagem" title="Rolagem: prévia tradicional" aria-pressed={mode === "scroll"} onClick={() => onModeChange("scroll")} className="h-8 w-8 rounded-lg text-muted-foreground transition-colors aria-pressed:bg-primary/15 aria-pressed:text-primary aria-pressed:shadow-sm"><Mouse className="h-4 w-4" /></Button>
        </div>
        {mode === "canvas" && <div className="flex items-center gap-0.5">
          <Button type="button" variant="ghost" size="icon" aria-label="Diminuir zoom" title="Diminuir zoom" className="h-8 w-8 rounded-lg text-muted-foreground" disabled={view.zoom <= MIN_ZOOM} onClick={() => zoomCenter(1 / 1.2)}><Minus className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="sm" title="Restaurar zoom para 100%" onClick={() => zoomCenter(1 / view.zoom)} className="h-8 min-w-14 rounded-lg px-2 text-xs font-medium tabular-nums">{Math.round(view.zoom * 100)}%</Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Aumentar zoom" title="Aumentar zoom" className="h-8 w-8 rounded-lg text-muted-foreground" disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomCenter(1.2)}><Plus className="h-4 w-4" /></Button>
          <span aria-hidden="true" className="mx-2 h-4 w-px bg-border/70" />
          <Button type="button" variant="ghost" size="icon" aria-label="Ajustar" title="Ajustar e-mail à área visível" className="h-8 w-8 rounded-lg text-muted-foreground" onClick={fit}><Maximize className="h-4 w-4" /></Button>
        </div>}
      </div>
      <div hidden={mode !== "canvas"}>
      <div
        ref={viewport}
        role="region"
        aria-label="Canvas de pré-visualização do e-mail"
        aria-describedby="email-canvas-help"
        tabIndex={0}
        className="relative h-[600px] min-w-0 touch-none select-none overflow-hidden overscroll-none bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        style={{ cursor: dragging ? "grabbing" : "grab", backgroundImage: "radial-gradient(circle, hsl(var(--muted-foreground) / 0.25) 1px, transparent 1px)", backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) return;
          if (drag.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          setDragging(true);
        }}
        onPointerMove={(event) => {
          const previous = drag.current;
          if (!previous || previous.id !== event.pointerId) return;
          event.preventDefault();
          event.stopPropagation();
          const dx = event.clientX - previous.x;
          const dy = event.clientY - previous.y;
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          setView((old) => ({ ...old, x: old.x + dx, y: old.y + dy }));
        }}
        onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
        onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
        onPointerCancel={() => { drag.current = null; setDragging(false); }}
        onKeyDown={(event) => {
          const moves: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
          if (moves[event.key]) {
            event.preventDefault();
            const [x, y] = moves[event.key];
            setView((old) => ({ ...old, x: old.x + x, y: old.y + y }));
          } else if (["+", "=", "-", "0"].includes(event.key)) {
            event.preventDefault();
            if (event.key === "0") fit();
            else zoomCenter(event.key === "-" ? 1 / 1.2 : 1.2);
          }
        }}
      >
        <iframe ref={frame} title="Prévia do e-mail" srcDoc={html} sandbox="allow-same-origin" tabIndex={-1} onLoad={measureEmail}
          className="pointer-events-none absolute left-0 top-0 border-0 bg-white shadow-xl"
          style={{ width: WIDTH, height, transformOrigin: "top left", transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} />
      </div>
      <p id="email-canvas-help" className="sr-only">Role para aproximar ou afastar. Use Ajustar para ver o e-mail inteiro. Teclado: setas, +, − e 0.</p>
      </div>
      {mode === "scroll" && <ScrollPreview html={html} />}
    </div>
  );
}
