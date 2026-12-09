import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

interface TextRevealProps {
  text: string;
  className?: string;
  delay?: number;
  as?: "h1" | "h2" | "h3" | "p" | "span";
}

/** Word-by-word masked reveal used for editorial headlines. */
export default function TextReveal({ text, className = "", delay = 0, as = "h2" }: TextRevealProps) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  const words = text.split(" ");

  if (reduce) {
    return <Tag className={className}>{text}</Tag>;
  }

  return (
    <Tag className={className} aria-label={text}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ y: "110%", opacity: 0 }}
            whileInView={{ y: "0%", opacity: 1 }}
            viewport={{ once: true, margin: "-12%" }}
            transition={{
              duration: 0.85,
              delay: delay + index * 0.045,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            {word}
            {index < words.length - 1 ? "\u00A0" : ""}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

export function Reveal({
  children,
  delay = 0,
  y = 24,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? undefined : { opacity: 0, y }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-8%" }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function Rule({ className = "" }: { className?: string }) {
  return <div className={`h-px w-full bg-mist/15 ${className}`} />;
}

export function Kicker({ children, tone = "signal" }: { children: ReactNode; tone?: "signal" | "pulse" | "alert" | "mist" }) {
  const color =
    tone === "pulse" ? "text-pulse" : tone === "alert" ? "text-alert" : tone === "mist" ? "text-mist" : "text-signal";
  return (
    <span className={`mono inline-flex items-center gap-2 ${color}`}>
      <span className="inline-block h-1 w-1 rounded-full bg-current" />
      {children}
    </span>
  );
}
