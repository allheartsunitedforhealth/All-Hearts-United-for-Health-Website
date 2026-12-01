import React, { useState } from 'react';

interface BrandLogoProps {
  className?: string;
}

export const OFFICIAL_LOGO_URL = '/assets/aistudio/Nonprofit_Logo_3dd6abae.jpg';

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-9 h-9' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <span
        className={`${className} relative inline-flex items-center justify-center rounded-xl overflow-hidden border border-[#EBD8CE] bg-[#F8B59A] shrink-0`}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="All Hearts United double hearts logo"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{
            transformOrigin: '49.53% 51.33%',
            transform: 'translate(0.47%, -1.33%) scale(2.45)',
          }}
          className="w-full h-full object-cover select-none pointer-events-none"
        />
        <span
          className="absolute inset-x-0 bottom-0 h-[11%] bg-[#F8B59A] pointer-events-none"
          aria-hidden="true"
        />
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0`}
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="12" fill="#F7B99B" />
      <path
        d="M20.5 31.5C19.9 31 11.5 24.7 11.5 18.6C11.5 15.6 13.8 13.4 16.7 13.4C18.4 13.4 19.7 14.3 20.5 15.3C21.3 14.3 22.6 13.4 24.3 13.4C27.2 13.4 29.5 15.6 29.5 18.6C29.5 24.7 21.1 31 20.5 31.5Z"
        fill="#F8819C"
        stroke="#801824"
        strokeWidth="1.6"
      />
      <path
        d="M28 32C27.5 31.6 21 26.8 21 22C21 19.6 22.8 17.9 25 17.9C26.4 17.9 27.4 18.6 28 19.4C28.6 18.6 29.6 17.9 31 17.9C33.2 17.9 35 19.6 35 22C35 26.8 28.5 31.6 28 32Z"
        fill="#CE3633"
        stroke="#801824"
        strokeWidth="1.6"
      />
    </svg>
  );
};
