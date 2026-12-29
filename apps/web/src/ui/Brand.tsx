import { useLogo } from '../season';

const TAGLINE = 'YAHEY! – yet another homepage editor, yeah!';

/** Logo with name: YAHEY! (yet another homepage editor, yeah!) */
export function Brand({ size = 28, className = '' }: { size?: number; className?: string }) {
  const logo = useLogo();
  return (
    <span className={`flex items-center gap-2 ${className}`} title={TAGLINE}>
      <img src={logo} alt="" width={size} height={size} style={{ width: size, height: size }} />
      <span className="font-mono text-base font-bold tracking-tight text-accent">YAHEY!</span>
    </span>
  );
}

/** Head of the setup pages: larger logo, next to it the name and the page title */
export function BrandTitle({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3.5">
      <img src={useLogo()} alt="" className="h-16 w-16 shrink-0" />
      <div>
        <div title={TAGLINE} className="font-mono text-xl font-bold leading-tight tracking-tight text-accent">YAHEY!</div>
        <h1 className="mt-1 text-base font-semibold text-fg">{title}</h1>
      </div>
    </div>
  );
}

/** Head of the sign-in page: large logo on the upper edge of its card. The title is only read out because the button says the same */
export function BrandHero({ title }: { title: string }) {
  return (
    <>
      {/* 5.5rem = padding of the card (p-6) + the half of the logo above the edge, which mt-16 on the card makes room for */}
      <img src={useLogo()} alt="" className="-mt-[5.5rem] mx-auto h-32 w-32" />
      <div title={TAGLINE} className="mb-6 mt-3 text-center font-mono text-2xl font-bold leading-tight tracking-tight text-accent">YAHEY!</div>
      <h1 className="sr-only">{title}</h1>
    </>
  );
}
