"use client";

// Quiet Footer: a full footer kept calm. The brand, a short description and the
// social marks on the left and three columns of links on the right; then the fine
// print on one line, with the ways to reach the studio (email, phone and address)
// beside it in the same small type.
//
// The one flourish is the hover: in each column, and along the social marks, a soft pill slides from link to link
// under the pointer (or keyboard focus), easing its size to each label, and fades
// away when the pointer leaves the column.
//
// Each pill is one element moved with transform and size, so gliding costs nothing.
// It appears where you first point rather than sliding in from wherever it last was,
// and reduced motion moves it without the glide.

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconMail, IconMapPin, IconPhone } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { BRANDS, type BrandKey } from "../_brands/brands";

export type FooterLink = { label: string; href: string };
export type FooterColumn = { title: string; links: readonly FooterLink[] };
export type FooterSocial = { brand: BrandKey; href: string };

export type QuietFooterProps = {
  /** Brand name at the top left and in the fine print. */
  name?: string;
  /** Your logo beside the name. Defaults to a simple mark. */
  logo?: ReactNode;
  /** Where the brand links. */
  brandHref?: string;
  /** A few lines under the brand. Empty hides it. */
  description?: string;
  /** Contact email. Empty hides it. */
  email?: string;
  /** Contact phone. Empty hides it. */
  phone?: string;
  /** Studio address in parts, joined with commas on one line. Empty hides it. */
  address?: readonly string[];
  columns?: readonly FooterColumn[];
  /** Social marks under the description. Empty hides them. */
  socials?: readonly FooterSocial[];
  legal?: readonly FooterLink[];
  /** The fine print. Defaults to "© <year> <name>". */
  copyright?: string;
  className?: string;
  style?: CSSProperties;
};

const DEFAULT_COLUMNS: readonly FooterColumn[] = [
  {
    title: "Work",
    links: [
      { label: "Case studies", href: "#" },
      { label: "Services", href: "#" },
      { label: "Industries", href: "#" },
      { label: "Process", href: "#" },
      { label: "Pricing", href: "#" },
    ],
  },
  {
    title: "Studio",
    links: [
      { label: "About", href: "#" },
      { label: "Team", href: "#" },
      { label: "Careers", href: "#" },
      { label: "Press", href: "#" },
      { label: "Awards", href: "#" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Journal", href: "#" },
      { label: "Guides", href: "#" },
      { label: "Newsletter", href: "#" },
      { label: "Templates", href: "#" },
      { label: "Open source", href: "#" },
    ],
  },
];
const DEFAULT_SOCIALS: readonly FooterSocial[] = [
  { brand: "x", href: "#" },
  { brand: "instagram", href: "#" },
  { brand: "dribbble", href: "#" },
  { brand: "linkedin", href: "#" },
  { brand: "github", href: "#" },
];
const DEFAULT_LEGAL: readonly FooterLink[] = [
  { label: "Privacy", href: "#" },
  { label: "Terms", href: "#" },
  { label: "Imprint", href: "#" },
];
const DEFAULT_ADDRESS = ["Rua das Flores 28", "Lisbon"];

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";
const LINK = `flex items-center gap-2 rounded-full px-2.5 py-[7px] text-[14px] tracking-[-0.006em] text-[var(--qf-muted)] transition-colors duration-200 hover:text-[var(--qf-ink)] focus-visible:text-[var(--qf-ink)] ${FOCUS}`;

/** A plain default mark: a crescent, two circles cut from each other. */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden>
      <defs>
        <mask id="quiet-footer-mark">
          <rect width="24" height="24" fill="#fff" />
          <circle cx="16" cy="9" r="8" fill="#000" />
        </mask>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="currentColor"
        mask="url(#quiet-footer-mark)"
      />
    </svg>
  );
}

/**
 * A list whose links share one hover pill: it glides between them, moved straight on
 * the element so hovering never renders.
 */
function GlideList({
  items,
  className,
}: {
  items: { key: string; href: string; label: ReactNode; aria?: string }[];
  className?: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);
  const place = (
    pill: HTMLSpanElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    pill.style.transform = `translate(${x}px, ${y}px)`;
    pill.style.width = `${w}px`;
    pill.style.height = `${h}px`;
  };
  const show = (el: HTMLElement) => {
    const list = listRef.current;
    const pill = pillRef.current;
    if (!list || !pill) return;
    const r = list.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const args = [b.left - r.left, b.top - r.top, b.width, b.height] as const;
    // coming in from nothing: jump into place and fade in, rather than slide from the last link
    if (!shown.current) {
      pill.style.transition = "none";
      place(pill, ...args);
      void pill.offsetWidth;
      pill.style.transition = "";
    }
    place(pill, ...args);
    pill.style.opacity = "1";
    shown.current = true;
  };
  const hide = () => {
    if (pillRef.current) pillRef.current.style.opacity = "0";
    shown.current = false;
  };
  return (
    <ul
      ref={listRef}
      className={cn("relative", className)}
      onPointerLeave={hide}
      onBlur={(e) =>
        !e.currentTarget.contains(e.relatedTarget as Node | null) && hide()
      }
    >
      <span
        ref={pillRef}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 rounded-full bg-black/[0.045] opacity-0 transition-[transform,width,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-opacity dark:bg-white/[0.07]"
      />
      {items.map((it) => (
        <li key={it.key} className="relative flex">
          <a
            href={it.href}
            aria-label={it.aria}
            onPointerEnter={(e) =>
              e.pointerType !== "touch" && show(e.currentTarget)
            }
            onFocus={(e) => show(e.currentTarget)}
            className={LINK}
          >
            {it.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function QuietFooter({
  name = "Lune",
  logo,
  brandHref = "/",
  description = "An independent design studio making calm, useful software for small teams and the people who use it every day.",
  email = "hello@lune.studio",
  phone = "+351 21 000 0000",
  address = DEFAULT_ADDRESS,
  columns = DEFAULT_COLUMNS,
  socials = DEFAULT_SOCIALS,
  legal = DEFAULT_LEGAL,
  copyright,
  className,
  style,
}: QuietFooterProps) {
  const [year] = useState(() => new Date().getFullYear());
  const pad = "px-[clamp(24px,5vw,80px)]";

  return (
    <footer
      className={cn(
        // ink for names and headings, muted for links and body, faint for the fine print
        "w-full text-[var(--qf-ink)] antialiased [--qf-faint:#a1a1a8] [--qf-ink:#18181b] [--qf-muted:#66666e] dark:[--qf-faint:#6b6b73] dark:[--qf-ink:#f4f4f5] dark:[--qf-muted:#a1a1a8]",
        className,
      )}
      style={{ fontFamily: "var(--footer-font, inherit)", ...style }}
    >
      <div
        className={cn(
          "grid gap-16 pt-20 sm:pt-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-12",
          pad,
        )}
      >
        <div className="flex max-w-sm flex-col items-start">
          <a
            href={brandHref}
            className={`flex items-center gap-2.5 rounded-md ${FOCUS}`}
          >
            {logo ?? <Mark />}
            <span className="text-[18px] font-semibold tracking-[-0.03em]">
              {name}
            </span>
          </a>
          {description && (
            <p className="mt-5 max-w-[21rem] text-pretty text-[15px] leading-[1.65] tracking-[-0.006em] text-[var(--qf-muted)]">
              {description}
            </p>
          )}
          {socials.length > 0 && (
            <GlideList
              className="-ml-2.5 mt-7 flex"
              items={socials.map((s) => ({
                key: s.brand,
                href: s.href,
                aria: BRANDS[s.brand].name,
                label: (
                  <svg
                    viewBox="0 0 24 24"
                    width={16}
                    height={16}
                    fill="currentColor"
                    aria-hidden
                    className="my-0.5"
                  >
                    <path d={BRANDS[s.brand].path} />
                  </svg>
                ),
              }))}
            />
          )}
        </div>

        <div>
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3"
          >
            {columns.map((col) => (
              <div key={col.title}>
                <h2 className="text-[13px] font-medium tracking-[-0.006em] lg:pt-1">
                  {col.title}
                </h2>
                <GlideList
                  className="-mx-2.5 mt-4 flex flex-col"
                  items={col.links.map((l) => ({
                    key: l.label,
                    href: l.href,
                    label: l.label,
                  }))}
                />
              </div>
            ))}
          </nav>
        </div>
      </div>

      {/* the fine print on the left; how to reach the studio on the right, in the same small type */}
      <div
        className={cn(
          "mt-20 flex flex-col gap-3 pb-10 text-[13px] tracking-[-0.006em] text-[var(--qf-faint)] sm:mt-28 md:flex-row md:items-center md:justify-between",
          pad,
        )}
      >
        <div className="order-last flex flex-wrap items-center gap-x-5 gap-y-1 md:order-none">
          <span>{copyright ?? `© ${year} ${name}`}</span>
          {legal.map((l) => (
            <a
              key={l.label}
              href={l.href}
              className={`rounded-md transition-colors duration-200 hover:text-[var(--qf-ink)] ${FOCUS}`}
            >
              {l.label}
            </a>
          ))}
        </div>
        {(email || phone || address.length > 0) && (
          <address className="flex flex-wrap items-center gap-x-6 gap-y-2 not-italic">
            {email && (
              <a
                href={`mailto:${email}`}
                className={`group/c flex items-center gap-2 rounded-md text-[var(--qf-muted)] transition-colors duration-200 hover:text-[var(--qf-ink)] ${FOCUS}`}
              >
                <IconMail
                  aria-hidden
                  size={15}
                  stroke={1.6}
                  className="shrink-0 text-[var(--qf-faint)] transition-colors duration-200 group-hover/c:text-current"
                />
                {email}
              </a>
            )}
            {phone && (
              <a
                href={`tel:${phone.replace(/\s+/g, "")}`}
                className={`group/c flex items-center gap-2 rounded-md tabular-nums transition-colors duration-200 hover:text-[var(--qf-ink)] ${FOCUS}`}
              >
                <IconPhone
                  aria-hidden
                  size={15}
                  stroke={1.6}
                  className="shrink-0"
                />
                {phone}
              </a>
            )}
            {address.length > 0 && (
              <span className="flex items-center gap-2">
                <IconMapPin
                  aria-hidden
                  size={15}
                  stroke={1.6}
                  className="shrink-0"
                />
                {address.join(", ")}
              </span>
            )}
          </address>
        )}
      </div>
    </footer>
  );
}
