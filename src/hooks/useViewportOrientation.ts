import { useEffect, useState } from 'react';

export type ScreenOrientation = 'portrait' | 'landscape';

export interface ViewportState {
  width: number;
  height: number;
  orientation: ScreenOrientation;
  isPortrait: boolean;
  isLandscape: boolean;
  isCompactHeight: boolean;
  isDesktopOval: boolean;
  isMobile: boolean;
}

function readViewport(): ViewportState {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      orientation: 'landscape',
      isPortrait: false,
      isLandscape: true,
      isCompactHeight: false,
      isDesktopOval: true,
      isMobile: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const orientation: ScreenOrientation = width >= height ? 'landscape' : 'portrait';
  const isMobile = width < 1024 || height < 500;
  return {
    width,
    height,
    orientation,
    isPortrait: orientation === 'portrait',
    isLandscape: orientation === 'landscape',
    isCompactHeight: height < 660,
    isDesktopOval: width >= 1024 && height >= 680,
    isMobile,
  };
}

export function useViewportOrientation(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(readViewport);

  useEffect(() => {
    const update = () => {
      setViewport(readViewport());
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return viewport;
}
