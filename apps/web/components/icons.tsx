import type { ReactNode } from 'react';

export type IconName =
  | 'copy'
  | 'external'
  | 'plus'
  | 'close'
  | 'arrow'
  | 'wifi'
  | 'eye'
  | 'lock'
  | 'download'
  | 'calendar'
  | 'chart'
  | 'check'
  | 'clock'
  | 'event'
  | 'home'
  | 'hotel'
  | 'link'
  | 'mail'
  | 'message'
  | 'mobile'
  | 'package'
  | 'pen'
  | 'phone'
  | 'play'
  | 'file'
  | 'restaurant'
  | 'shield'
  | 'spark'
  | 'team';

const paths: Record<IconName, ReactNode> = {
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="3" />
      <path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2" />
    </>
  ),
  external: (
    <path d="M14 4h6v6m0-6L10 14m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4" />
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  close: <path d="M5 5l14 14m0-14L5 19" />,
  arrow: <path d="m9 6 6 6-6 6M4 12h11" />,
  wifi: (
    <path d="M2 8a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0m-9.6 3.8a5 5 0 0 1 6.2 0M12 19h.01" />
  ),
  eye: <path d="M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0" />,
  lock: <path d="M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />,
  calendar: <path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" />,
  chart: <path d="M5 19V9m5 10V5m5 14v-7m5 7V3M3 21h19" />,
  check: <path d="m5 12 4 4L19 6" />,
  clock: <path d="M12 7v5l3 2m7-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />,
  event: <path d="M5 5h14v14H5zM8 2v6m8-6v6M5 9h14m-8 3h2m-5 0h1m7 0h1m-9 3h1m3 0h1m3 0h1" />,
  home: <path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z" />,
  hotel: <path d="M4 21V5h10v16M8 9h2m-2 4h2m-2 4h2m4-8h6v12m-3-8h1m-1 4h1M2 21h20" />,
  link: (
    <path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1m3.1 5.8a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20l1.1-1.1" />
  ),
  mail: <path d="M3 5h18v14H3zM3 6l9 7 9-7" />,
  message: <path d="M4 4h16v12H8l-4 4V4Zm4 5h8m-8 3h5" />,
  mobile: <path d="M7 2h10v20H7zM10 5h4m-3 14h2" />,
  package: <path d="m12 2 9 5-9 5-9-5 9-5Zm9 5v10l-9 5-9-5V7m9 5v10" />,
  pen: <path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Zm10-12 3 3" />,
  phone: (
    <path d="M6 3h4l2 5-3 2c1.3 2.7 3.3 4.7 6 6l2-3 5 2v4c0 1.1-.9 2-2 2C10.6 21 3 13.4 3 4a1 1 0 0 1 1-1h2Z" />
  ),
  play: <path d="M8 5v14l11-7Z" />,
  file: <path d="M6 2h8l4 4v16H6zM14 2v5h5M9 12h6m-6 4h6" />,
  restaurant: <path d="M7 3v8m-3-8v5a3 3 0 0 0 6 0V3m-3 8v10m8-18v18m0-18c3 2 4 5 4 8h-4" />,
  shield: <path d="M12 2 4 5v6c0 5.2 3.2 9 8 11 4.8-2 8-5.8 8-11V5l-8-3Zm-4 10 3 3 5-6" />,
  spark: (
    <path d="m12 2 1.5 5.5L19 9l-5.5 1.5L12 16l-1.5-5.5L5 9l5.5-1.5L12 2Zm7 13 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
  ),
  team: (
    <path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7-1a3 3 0 1 0 0-6m-7 9c-4 0-7 2-7 5v2h14v-2c0-3-3-5-7-5Zm7-1c3.5 0 6 1.8 6 4.5V19h-4" />
  ),
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}
