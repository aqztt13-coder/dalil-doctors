import React from 'react';
import {
  Stethoscope,
  Smile,
  Pill,
  FlaskConical,
  Building2,
  ScanLine,
  Activity,
  HeartPulse,
  BriefcaseMedical,
  ClipboardPlus,
  HelpCircle,
  Hospital,
} from 'lucide-react';
import type { LogoVariant, MainCategoryId } from '../types/directory';

interface BrandLogoProps {
  size?: number;
  className?: string;
  variant?: LogoVariant;
}

/**
 * Custom Basra Medical Directory SVG mark combining a location pin,
 * medical cross, and warm gold heritage ring.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 40,
  className = '',
  variant = 'default',
}) => {
  if (variant === 'minimal') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="512" height="512" rx="112" fill="var(--brand-primary, #102A43)" />
        <rect x="224" y="132" width="64" height="248" rx="16" fill="var(--brand-accent, #0D9488)" />
        <rect x="132" y="224" width="248" height="64" rx="16" fill="var(--brand-accent, #0D9488)" />
        <circle cx="256" cy="256" r="22" fill="var(--brand-gold, #C5A46D)" />
      </svg>
    );
  }

  if (variant === 'monogram') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="512" height="512" rx="112" fill="var(--brand-primary, #102A43)" />
        <rect
          x="36"
          y="36"
          width="440"
          height="440"
          rx="84"
          stroke="var(--brand-gold, #C5A46D)"
          strokeWidth="10"
          strokeOpacity="0.6"
        />
        <path
          d="M256 108C190 108 136 162 136 228C136 312 256 410 256 410C256 410 376 312 376 228C376 162 322 108 256 108Z"
          fill="var(--brand-accent, #0D9488)"
          fillOpacity="0.24"
          stroke="var(--brand-accent, #0D9488)"
          strokeWidth="12"
        />
        <rect x="236" y="172" width="40" height="112" rx="10" fill="#F8FAFC" />
        <rect x="200" y="208" width="112" height="40" rx="10" fill="#F8FAFC" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="512" height="512" rx="112" fill="var(--brand-primary, #102A43)" />
      <circle
        cx="256"
        cy="256"
        r="212"
        stroke="var(--brand-gold, #C5A46D)"
        strokeOpacity="0.38"
        strokeWidth="7"
      />
      <path
        d="M256 84C178.68 84 116 146.68 116 224C116 322 256 436 256 436C256 436 396 322 396 224C396 146.68 333.32 84 256 84Z"
        fill="var(--brand-accent, #0D9488)"
      />
      <path
        d="M256 106C190.83 106 138 158.83 138 224C138 302.5 234 391 256 410C278 391 374 302.5 374 224C374 158.83 321.17 106 256 106Z"
        stroke="var(--brand-gold, #C5A46D)"
        strokeWidth="5"
        strokeOpacity="0.75"
      />
      <circle cx="256" cy="218" r="76" fill="#F8FAFC" />
      <rect x="236" y="166" width="40" height="104" rx="10" fill="var(--brand-primary, #102A43)" />
      <rect x="204" y="198" width="104" height="40" rx="10" fill="var(--brand-primary, #102A43)" />
      <circle cx="256" cy="218" r="10" fill="var(--brand-gold, #C5A46D)" />
    </svg>
  );
};

export const CategoryIcon: React.FC<{
  category: MainCategoryId;
  className?: string;
}> = ({ category, className = 'w-5 h-5' }) => {
  switch (category) {
    case 'doctors':
      return <Stethoscope className={className} />;
    case 'dental':
      return <Smile className={className} />;
    case 'pharmacies':
      return <Pill className={className} />;
    case 'labs':
      return <FlaskConical className={className} />;
    case 'hospitals':
      return <Hospital className={className} />;
    case 'radiology':
      return <ScanLine className={className} />;
    case 'centers':
      return <Building2 className={className} />;
    case 'physiotherapy':
      return <Activity className={className} />;
    case 'clinics':
      return <ClipboardPlus className={className} />;
    case 'equipment':
      return <BriefcaseMedical className={className} />;
    case 'other':
      return <HeartPulse className={className} />;
    case 'unclassified':
    default:
      return <HelpCircle className={className} />;
  }
};
