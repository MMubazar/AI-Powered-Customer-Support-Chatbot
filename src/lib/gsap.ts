'use client';

/*
  The single place GSAP is configured.

  Every component that animates imports `gsap` and `useGSAP` from here rather
  than from the package, for three reasons:

  1. Plugins get registered exactly once, on the client, before any tween runs.
     Registering inside a component would race with the first render.
  2. `gsap.defaults` is set here, so a tween written without an ease still matches
     the rest of the interface instead of falling back to GSAP's `power1.out`.
  3. `useGSAP` scopes every animation to a `gsap.context`, which reverts on
     unmount. In a console where panels mount and unmount on every route change,
     an unreverted timeline is a memory leak that also keeps repainting.
*/

import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DUR, GSAP_EASE } from './motion';

let registered = false;

if (typeof window !== 'undefined' && !registered) {
  registered = true;
  gsap.registerPlugin(useGSAP, ScrollTrigger);
  gsap.defaults({ ease: GSAP_EASE.outQuint, duration: DUR.base });
  // Panels unmount mid-tween on every route change and a socket update can
  // remove a row while its reveal is still running. That is expected here, so
  // the null-target warning is noise rather than a signal.
  gsap.config({ nullTargetWarn: false });
}

export { gsap, useGSAP, ScrollTrigger };
