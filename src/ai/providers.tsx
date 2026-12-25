import type { ComponentType } from 'react'
import { cn } from '@/lib/cn'
import type { ServiceId } from './connections'

/** fal's mark (from fal.ai's own logo), on its pink app-icon tile. */
function FalLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="fal.ai" className={cn('shrink-0', className)}>
      <rect width="64" height="64" rx="15" fill="#f57ec3" />
      <path
        fill="#fff"
        transform="translate(10.96 10.29) scale(0.9)"
        d="M30.1572 0.740234C30.9673 0.740234 31.6167 1.39887 31.6943 2.20508C32.3852 9.39826 38.1101 15.1235 45.3037 15.8145C46.1101 15.8919 46.7693 16.5406 46.7695 17.3506V30.8955C46.7695 31.7057 46.1102 32.3552 45.3037 32.4326C38.1102 33.1235 32.3853 38.848 31.6943 46.041C31.6169 46.8474 30.9674 47.5068 30.1572 47.5068H16.6123C15.8021 47.5068 15.1526 46.8474 15.0752 46.041C14.3842 38.8479 8.6585 33.1234 1.46484 32.4326C0.658559 32.355 0 31.7055 0 30.8955V17.3506C0.000233303 16.5408 0.658715 15.8921 1.46484 15.8145C8.65857 15.1236 14.3843 9.39832 15.0752 2.20508C15.1529 1.39888 15.8023 0.740234 16.6123 0.740234H30.1572ZM23.4648 9.99512C15.6919 9.99512 9.39062 16.3029 9.39062 24.084C9.39072 31.865 15.692 38.1729 23.4648 38.1729C31.2375 38.1726 37.538 31.8649 37.5381 24.084C37.5381 16.303 31.2375 9.99535 23.4648 9.99512Z"
      />
    </svg>
  )
}

/** A routing mark for OpenRouter on a light tile: drawn here, not OpenRouter's own artwork. */
function OpenRouterLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="OpenRouter"
      className={cn('shrink-0', className)}
    >
      <rect width="64" height="64" rx="15" fill="#f4f4f5" />
      <g fill="none" stroke="#18181b" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 32h10c8 0 10-10 20-10h6" />
        <path d="M22 32c8 0 10 10 20 10h6" />
        <path d="M43 15l8 7-8 7" />
        <path d="M43 35l8 7-8 7" />
      </g>
    </svg>
  )
}

/** A four-point spark for Google Gemini on a light tile: drawn here, not Google's own artwork. */
function GeminiLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="Google Gemini"
      className={cn('shrink-0', className)}
    >
      <rect width="64" height="64" rx="15" fill="#eef3fe" />
      <path
        fill="#3b6ff5"
        d="M32 10c1.6 11.6 10.4 20.4 22 22-11.6 1.6-20.4 10.4-22 22-1.6-11.6-10.4-20.4-22-22 11.6-1.6 20.4-10.4 22-22Z"
      />
    </svg>
  )
}

/** A chip for a model on this computer, on a dark tile: drawn here. */
function LocalLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="Local service"
      className={cn('shrink-0', className)}
    >
      <rect width="64" height="64" rx="15" fill="#18181b" />
      <g fill="none" stroke="#34d399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <rect x="21" y="21" width="22" height="22" rx="4" />
        <path d="M27 21v-8M37 21v-8M27 51v-8M37 51v-8M21 27h-8M21 37h-8M51 27h-8M51 37h-8" />
      </g>
      <rect x="28" y="28" width="8" height="8" rx="1.5" fill="#34d399" />
    </svg>
  )
}

export interface AiProvider {
  id: ServiceId
  name: string
  /** A shorter name where room is tight. */
  short?: string
  Logo: ComponentType<{ className?: string }>
  /** One line under the name in Settings. */
  description: string
  /** Shown on the default picker's card. */
  tagline: string
  keysUrl: string
  /** The same address without the scheme, as link text. */
  keysLabel: string
  billingUrl: string
  billingLabel: string
  keyPlaceholder: string
  /** The service reports no balance: where to look instead is `billingUrl`. */
  noBalance?: true
  /**
   * A model on this computer, not an account in the cloud: there is an
   * address in place of a key, and nothing is billed.
   */
  local?: true
}

/**
 * The AI services WebMedia can connect to. Each shows its own logo next to
 * its balance in the header, so it stays clear whose credit is whose.
 */
export const providers: Record<ServiceId, AiProvider> = {
  fal: {
    id: 'fal',
    name: 'fal.ai',
    Logo: FalLogo,
    description: 'FLUX.2, Nano Banana, Seedream. Pay as you go on your own fal account.',
    tagline: 'All tools and every step',
    keysUrl: 'https://fal.ai/dashboard/keys',
    keysLabel: 'fal.ai/dashboard/keys',
    billingUrl: 'https://fal.ai/dashboard/billing',
    billingLabel: 'fal.ai/dashboard/billing',
    keyPlaceholder: 'Paste your fal.ai key',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    Logo: OpenRouterLogo,
    description: 'Nano Banana, GPT Image, FLUX.2, Seedream on one key. Pay as you go.',
    tagline: 'One key, many model makers',
    keysUrl: 'https://openrouter.ai/settings/keys',
    keysLabel: 'openrouter.ai/settings/keys',
    billingUrl: 'https://openrouter.ai/settings/credits',
    billingLabel: 'openrouter.ai/settings/credits',
    keyPlaceholder: 'sk-or-v1-…',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    short: 'Gemini',
    Logo: GeminiLogo,
    description:
      'Nano Banana straight from Google, at its own prices. Images need a paid project; reading photos is free.',
    tagline: 'Nano Banana at Google’s own price',
    keysUrl: 'https://aistudio.google.com/api-keys',
    keysLabel: 'aistudio.google.com/api-keys',
    billingUrl: 'https://aistudio.google.com/billing',
    billingLabel: 'aistudio.google.com/billing',
    keyPlaceholder: 'Paste your Gemini API key',
    noBalance: true,
  },
  local: {
    id: 'local',
    name: 'Local',
    Logo: LocalLogo,
    description:
      'FLUX.2 Klein on this computer, through the local service of this project. Free, and nothing leaves the computer.',
    tagline: 'On this computer, free',
    // No key to create: Settings says how to start the service instead.
    keysUrl: '',
    keysLabel: '',
    billingUrl: '',
    billingLabel: '',
    keyPlaceholder: 'http://127.0.0.1:8765',
    noBalance: true,
    local: true,
  },
}
