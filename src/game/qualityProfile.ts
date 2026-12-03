export type QualityTier = 'low' | 'mid' | 'high';

export interface DeviceCapabilities {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  devicePixelRatio?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  reducedMotion?: boolean;
  userAgent?: string;
}

export interface QualitySettings {
  tier: QualityTier;
  maxDpr: number;
  useFoodGlowGradient: boolean;
  useFoodSparkle: boolean;
  particleScale: number;
  ringEnabled: boolean;
  themeCacheStep: number;
}

const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: {
    tier: 'low',
    maxDpr: 1.25,
    useFoodGlowGradient: false,
    useFoodSparkle: false,
    particleScale: 0.45,
    ringEnabled: false,
    themeCacheStep: 0.14,
  },
  mid: {
    tier: 'mid',
    maxDpr: 1.5,
    useFoodGlowGradient: true,
    useFoodSparkle: true,
    particleScale: 0.72,
    ringEnabled: true,
    themeCacheStep: 0.08,
  },
  high: {
    tier: 'high',
    maxDpr: 2,
    useFoodGlowGradient: true,
    useFoodSparkle: true,
    particleScale: 1,
    ringEnabled: true,
    themeCacheStep: 0.05,
  },
};

export function resolveQualityTier(caps: DeviceCapabilities): QualityTier {
  if (caps.reducedMotion) {
    return 'low';
  }

  const cores = caps.hardwareConcurrency;
  const mem = caps.deviceMemory;
  const ua = (caps.userAgent ?? '').toLowerCase();
  const isMobileUa = /android|iphone|ipad|ipod|mobile/.test(ua);
  const minDim = Math.min(
    caps.viewportWidth ?? 1280,
    caps.viewportHeight ?? 800,
  );

  // Entry-level / older phones (e.g. <= 3GB RAM, <= 4 cores, or <= 2GB RAM anywhere)
  if (mem !== undefined && mem <= 2) {
    return 'low';
  }
  if (cores !== undefined && cores <= 2) {
    return 'low';
  }
  if (
    isMobileUa &&
    ((mem !== undefined && mem <= 3) || (cores !== undefined && cores <= 4))
  ) {
    return 'low';
  }

  // Mid-range mobile/tablet/laptop (e.g. 4GB RAM or compact mobile viewport)
  if (
    (mem !== undefined && mem <= 4) ||
    (cores !== undefined && cores <= 4) ||
    (isMobileUa && minDim <= 430 && mem === undefined)
  ) {
    return 'mid';
  }

  return 'high';
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof window === 'undefined') {
    return {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      devicePixelRatio: 1,
      viewportWidth: 1280,
      viewportHeight: 800,
      reducedMotion: false,
      userAgent: '',
    };
  }

  const nav = navigator as Navigator & {deviceMemory?: number};
  const reducedMotion =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  return {
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === 'number'
        ? nav.hardwareConcurrency
        : undefined,
    deviceMemory:
      typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    devicePixelRatio:
      typeof window.devicePixelRatio === 'number'
        ? window.devicePixelRatio
        : 1,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    reducedMotion,
    userAgent: nav.userAgent ?? '',
  };
}

export function getQualitySettings(tier: QualityTier): QualitySettings {
  return QUALITY_PRESETS[tier];
}

export function stepDownQualityTier(tier: QualityTier): QualityTier {
  if (tier === 'high') return 'mid';
  return 'low';
}

export function computeOptimalBackingSize(
  cssWidth: number,
  cssHeight: number,
  deviceDpr: number,
  maxDpr: number,
  logicalWidth: number,
  logicalHeight: number,
): {width: number; height: number} {
  const effectiveDpr = Math.max(1, Math.min(deviceDpr || 1, maxDpr));
  const safeCssW = cssWidth > 0 ? cssWidth : logicalWidth;
  const safeCssH = cssHeight > 0 ? cssHeight : logicalHeight;

  // Never allocate a backing buffer dramatically larger than what CSS pixels * effectiveDpr need,
  // while guaranteeing crisp rendering up to logicalWidth * effectiveDpr on large screens.
  const minBackingW = Math.min(logicalWidth, 360);
  const minBackingH = Math.min(logicalHeight, 360);

  const targetW = Math.round(
    Math.max(
      minBackingW,
      Math.min(logicalWidth * maxDpr, safeCssW * effectiveDpr),
    ),
  );
  const targetH = Math.round(
    Math.max(
      minBackingH,
      Math.min(logicalHeight * maxDpr, safeCssH * effectiveDpr),
    ),
  );

  return {width: targetW, height: targetH};
}

export function quantizeFadeStep(progress: number, step: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const safeStep = Math.max(0.01, step);
  return Math.min(1, Math.round(progress / safeStep) * safeStep);
}
