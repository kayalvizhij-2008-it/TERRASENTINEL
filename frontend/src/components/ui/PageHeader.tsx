import type { ReactNode } from "react";
import TextReveal, { Kicker } from "./TextReveal";

interface PageHeaderProps {
  index: string;
  kicker: string;
  title: string;
  description: string;
  aside?: ReactNode;
}

export default function PageHeader({ index, kicker, title, description, aside }: PageHeaderProps) {
  return (
    <header className="relative border-b border-mist/10 bg-ink pt-28 md:pt-32">
      <div className="mx-auto max-w-[1560px] px-5 pb-10 md:px-8 md:pb-12">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <div className="flex items-center gap-4">
              <span className="font-display text-5xl leading-none text-mist/15 md:text-7xl">{index}</span>
              <Kicker>{kicker}</Kicker>
            </div>
            <TextReveal
              as="h1"
              text={title}
              className="display mt-5 text-[clamp(2.1rem,5vw,4.2rem)] text-paper"
            />
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-mist/65 md:text-[15px]">
              {description}
            </p>
          </div>
          {aside && <div className="lg:text-right">{aside}</div>}
        </div>
      </div>
    </header>
  );
}
