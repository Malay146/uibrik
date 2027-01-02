"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { cn } from "@/lib/utils";
import type { Finish, Part, ProductStage } from "./product-stage";

// Choose a finish on the product itself. Point at a colour and a small patch
// of it appears, on the side you are pointing from. Pick it and it spreads
// over the whole surface with a wet edge, meeting every curve on the way, as
// the name respells itself and the price rolls. The handle takes its own
// finishes: switch to it below, or press it on the product, and it turns to
// face you. Drag to spin, and press the lid to look inside.
//
// three.js (see product-stage.ts) loads after the page has painted. Comes with
// a kettle; pass `model` for your own .glb, with `paint`
// and `trimPaint` for the parts to colour.

export type { Finish } from "./product-stage";

export const FINISHES: Finish[] = [
  { id: "ink", name: "Matte black", color: "#1d1e21", price: 149, rough: 0.52 },
  { id: "steel", name: "Polished steel", color: "#d3d5d8", price: 169, metal: 1, rough: 0.17 },
  { id: "copper", name: "Copper", color: "#d58a62", price: 199, metal: 1, rough: 0.2 },
  { id: "bone", name: "Bone", color: "#e9dfcd", price: 149, rough: 0.42, gloss: 0.35 },
  { id: "sage", name: "Sage", color: "#7f927b", price: 149, rough: 0.42, gloss: 0.35 },
];

export const HANDLES: Finish[] = [
  { id: "black", name: "Black handle", color: "#1a1b1d", price: 0, rough: 0.5 },
  { id: "walnut", name: "Walnut handle", color: "#8a5a3c", price: 30, rough: 0.46, gloss: 0.25, grain: 1 },
  { id: "oak", name: "Oak handle", color: "#d9ae7c", price: 30, rough: 0.5, gloss: 0.2, grain: 0.75 },
  { id: "brass", name: "Brass handle", color: "#d6ac58", price: 45, metal: 1, rough: 0.22 },
];

export type FinishPickerProps = {
  finishes?: readonly Finish[];
  /** id of the finish. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  /** Finishes for the second part. Their price is added on. An empty list leaves only the body to choose. */
  trims?: readonly Finish[];
  trim?: string;
  defaultTrim?: string;
  onTrimChange?: (id: string) => void;
  /** What the two parts are called. */
  parts?: readonly [body: string, trim: string];
  /** ISO code for the price. */
  currency?: string;
  /** URL of a .glb to show instead of the kettle. */
  model?: string;
  /** Mesh or material name in the model that takes the finish. All of it when left out. */
  paint?: string;
  /** Mesh or material name in the model for the second part. */
  trimPaint?: string;
  /** What the product is, for screen readers. */
  label?: string;
  className?: string;
};

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function FinishPicker({
  finishes = FINISHES,
  value,
  defaultValue = finishes[0]?.id,
  onValueChange,
  trims = HANDLES,
  trim,
  defaultTrim = trims[0]?.id,
  onTrimChange,
  parts = ["Body", "Handle"],
  currency = "USD",
  model,
  paint,
  trimPaint,
  label = "Pour-over kettle",
  className,
}: FinishPickerProps) {
  const reduce = !!useReducedMotion();
  const [inner, setInner] = useState(defaultValue);
  const [innerTrim, setInnerTrim] = useState(defaultTrim);
  const [part, setPart] = useState<Part>("body");
  const two = trims.length > 0 && (!model || !!trimPaint);
  const wears = { body: finishes.find((f) => f.id === (value ?? inner)) ?? finishes[0]!, trim: two ? (trims.find((f) => f.id === (trim ?? innerTrim)) ?? trims[0]!) : undefined };
  const list = part === "trim" && two ? trims : finishes;
  const finish = (part === "trim" && wears.trim) || wears.body;
  const index = list.indexOf(finish);
  // Pointing at a finish names and prices it before it is picked.
  const [eyed, setEyed] = useState<Finish | null>(null);
  const shown = eyed && list.includes(eyed) ? eyed : finish;
  const price = shown.price + ((part === "trim" ? wears.body : wears.trim)?.price ?? 0);
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<"loading" | "here" | "flat">("loading");
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ProductStage | null>(null);
  const worn = useRef<Partial<Record<Part, string>>>({});
  const grip = useRef<{ x: number; y: number; t: number; far: number } | null>(null);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const side = (i: number) => (list.length < 2 ? 0 : (i / (list.length - 1)) * 2 - 1);

  useEffect(() => {
    let gone = false;
    let ro: ResizeObserver | undefined;
    import("./product-stage")
      .then(async ({ ProductStage }) => {
        const el = canvas.current;
        if (gone || !el) return;
        const s = new ProductStage(el);
        stage.current = s;
        worn.current = {};
        ro = new ResizeObserver(() => s.resize(el.clientWidth, el.clientHeight));
        ro.observe(el);
        await s.load(model, paint, trimPaint);
        if (!gone) setProduct("here");
      })
      .catch(() => !gone && setProduct("flat"));
    return () => {
      gone = true;
      ro?.disconnect();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [model, paint, trimPaint]);

  useEffect(() => {
    const s = stage.current;
    if (!s || product !== "here") return;
    s.still = reduce;
    for (const [p, f, all] of [["body", wears.body, finishes], ["trim", wears.trim, trims]] as const) {
      if (!f || worn.current[p] === f.id) continue;
      const i = all.indexOf(f);
      s.wear(p, f, worn.current[p] === undefined ? undefined : all.length < 2 ? 0 : (i / (all.length - 1)) * 2 - 1);
      worn.current[p] = f.id;
    }
  }, [product, wears.body, wears.trim, finishes, trims, reduce]);

  useEffect(() => stage.current?.raise(open ? 1 : 0), [open]);

  const pick = (i: number) => {
    const f = list[i]!;
    if (f.id === finish.id) return;
    if (part === "trim") {
      if (trim === undefined) setInnerTrim(f.id);
      onTrimChange?.(f.id);
    } else {
      if (value === undefined) setInner(f.id);
      onValueChange?.(f.id);
    }
  };
  const turnTo = (p: Part) => {
    stage.current?.peek(part, null);
    setEyed(null);
    setPart(p);
    stage.current?.show(p);
  };
  const under = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    return stage.current?.at(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2) ?? null;
  };
  const letGo = (e: React.PointerEvent) => {
    const g = grip.current;
    if (!g) return;
    grip.current = null;
    stage.current?.drop(g.far > 6 && e.timeStamp - g.t < 60);
    if (g.far > 6 || e.type !== "pointerup") return;
    const hit = under(e);
    if (hit === "lid") setOpen((v) => !v);
    else if (hit && two && hit !== part) turnTo(hit);
  };

  return (
    <div className={cn("flex w-full max-w-[420px] select-none flex-col items-center", className)}>
      <div
        role="img"
        aria-label={`${label}, ${[wears.body.name, wears.trim?.name].filter(Boolean).join(", ")}`}
        className="relative w-full cursor-grab touch-pan-y active:cursor-grabbing"
        style={{ aspectRatio: "1.5" }}
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          grip.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0 };
        }}
        onPointerMove={(e) => {
          const g = grip.current;
          if (!g) {
            if (e.pointerType !== "mouse" || product !== "here") return;
            // The lid stirs under the pointer, to say it comes off.
            const hit = under(e);
            if (!open) stage.current?.raise(hit === "lid" ? 0.14 : 0);
            e.currentTarget.style.cursor = hit === "lid" || (two && hit && hit !== part) ? "pointer" : "";
            return;
          }
          const far = g.far + Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y);
          stage.current?.drag(e.clientX - g.x, e.clientY - g.y, (e.timeStamp - g.t) / 1000);
          grip.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, far };
        }}
        onPointerLeave={() => !open && stage.current?.raise(0)}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        <canvas ref={canvas} aria-hidden className={cn("absolute inset-0 h-full w-full transition-opacity duration-500", product === "here" ? "opacity-100" : "opacity-0")} />
        {product === "flat" && <span aria-hidden className="absolute left-1/2 top-1/2 size-40 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300" style={{ background: wears.body.color }} />}
      </div>

      <div className="mt-3 flex h-7 items-baseline gap-2.5 text-[17px] font-medium text-foreground">
        <Respell text={shown.name} still={reduce} />
        <motion.span layout={reduce ? false : "position"} transition={{ type: "spring", visualDuration: 0.35, bounce: 0 }} className="text-foreground/60">
          <NumberFlow value={price} locales="en-US" format={{ style: "currency", currency, maximumFractionDigits: 0 }} animated={!reduce} />
        </motion.span>
      </div>

      <div className="relative mt-3 h-11 w-full">
        <AnimatePresence initial={false}>
          <motion.div
            key={part}
            role="radiogroup"
            aria-label={`${parts[part === "trim" ? 1 : 0]} finish`}
            className="absolute inset-0 flex justify-center"
            initial="off"
            animate="on"
            exit="gone"
            onPointerLeave={() => {
              stage.current?.peek(part, null);
              setEyed(null);
            }}
          >
            {list.map((f, i) => (
              <motion.button
                key={f.id}
                ref={(el) => {
                  radios.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={i === index}
                aria-label={f.name}
                tabIndex={i === index ? 0 : -1}
                variants={{
                  off: { opacity: 0, scale: reduce ? 1 : 0.6 },
                  on: { opacity: 1, scale: 1, transition: reduce ? { duration: 0 } : { type: "spring", visualDuration: 0.3, bounce: 0.2, delay: 0.08 + i * 0.03 } },
                  gone: { opacity: 0, transition: { duration: reduce ? 0 : 0.08 } },
                }}
                onClick={() => pick(i)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse") return;
                  stage.current?.peek(part, f, side(i));
                  setEyed(f);
                }}
                onKeyDown={(e) => {
                  const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                  if (!way) return;
                  e.preventDefault();
                  const to = (i + way + list.length) % list.length;
                  radios.current[to]?.focus();
                  pick(to);
                }}
                className="group relative grid size-11 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-[3px] rounded-full ring-2 ring-inset ring-foreground transition-[scale,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    i === index ? "scale-100 opacity-100" : "scale-[0.72] opacity-0",
                  )}
                />
                <span className="relative size-7 rounded-full transition-transform duration-200 group-active:scale-90" style={{ background: swatch(f) }} />
              </motion.button>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>

      {two && (
        <div role="radiogroup" aria-label="Part" className="relative mt-4 flex h-11 rounded-full bg-[#f0f0f2] p-1 dark:bg-[#242426]">
          <motion.span
            aria-hidden
            className="absolute left-1 top-1 h-9 w-[104px] rounded-full bg-white dark:bg-[#3a3a3d]"
            initial={false}
            animate={{ x: part === "trim" ? 104 : 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", visualDuration: 0.3, bounce: 0.15 }}
          />
          {(["body", "trim"] as const).map((p, i) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={part === p}
              onClick={() => turnTo(p)}
              className={cn(
                "relative flex h-9 w-[104px] cursor-pointer items-center justify-center gap-2 rounded-full text-[14px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-foreground/40",
                part === p ? "text-foreground" : "text-foreground/60 hover:text-foreground",
              )}
            >
              {/* What the part is wearing now. */}
              <span aria-hidden className="size-3.5 rounded-full" style={{ background: swatch(wears[p]!) }} />
              {parts[i]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const swatch = ({ color, metal, grain }: Finish) =>
  metal
    ? `linear-gradient(145deg, color-mix(in oklab, ${color}, white 55%), ${color} 45%, color-mix(in oklab, ${color}, black 28%))`
    : grain
      ? `repeating-linear-gradient(97deg, color-mix(in oklab, ${color}, black 26%) 0 1px, ${color} 2px 4px, color-mix(in oklab, ${color}, black 14%) 5px 6px)`
      : `linear-gradient(145deg, color-mix(in oklab, ${color}, white 24%), ${color} 75%)`;

// Slides what stays to its new place. Positions are read inside the line, so
// the line itself is free to move at the same time.
function useSlide(text: string, still: boolean) {
  const line = useRef<HTMLParagraphElement & HTMLSpanElement>(null);
  const was = useRef(new Map<string, number>());
  useIsoLayoutEffect(() => {
    const now = new Map<string, number>();
    line.current?.querySelectorAll<HTMLElement>("[data-k]").forEach((el) => {
      const k = el.dataset.k!;
      const x = (el.parentElement as HTMLElement).offsetLeft;
      // A piece on its way out is still here, after or before its replacement.
      if ((el.parentElement as HTMLElement).dataset.motionPopId) return;
      now.set(k, x);
      const from = was.current.get(k);
      if (from === undefined || from === x || still) return;
      const live = new DOMMatrix(getComputedStyle(el).transform).m41;
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ transform: `translateX(${from - x + live}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    });
    was.current = now;
  }, [text, still]);
  return line;
}

// Letters the two names share slide to their new place; the rest swap.
function Respell({ text, still }: { text: string; still: boolean }) {
  const seen: Record<string, number> = {};
  const letters = [...text].map((c) => {
    const k = c.toLowerCase();
    seen[k] = (seen[k] ?? 0) + 1;
    return { c, key: `${k}${seen[k]}` };
  });
  const line = useSlide(text, still);
  return (
    <span ref={line} className="relative inline-flex whitespace-pre">
      <span className="sr-only">{text}</span>
      <AnimatePresence initial={false} mode="popLayout">
        {letters.map(({ c, key }, i) => (
          <motion.span
            key={key}
            aria-hidden
            className="inline-block whitespace-pre"
            initial={{ opacity: 0, y: still ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: still ? 0 : -6, transition: { duration: still ? 0 : 0.1 } }}
            transition={still ? { duration: 0 } : { type: "spring", visualDuration: 0.35, bounce: 0, delay: 0.1 + i * 0.012, opacity: { duration: 0.16, delay: 0.1 + i * 0.012 } }}
          >
            <span data-k={key} className="inline-block whitespace-pre">
              {c}
            </span>
          </motion.span>
        ))}
      </AnimatePresence>
    </span>
  );
}
