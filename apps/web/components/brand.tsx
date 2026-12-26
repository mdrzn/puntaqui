import Image from 'next/image';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Image
      className={compact ? 'brand-wordmark-image compact' : 'brand-wordmark-image'}
      src="/brand/puntaqui.svg"
      alt="PuntaQui"
      width={168}
      height={30}
      unoptimized
    />
  );
}
