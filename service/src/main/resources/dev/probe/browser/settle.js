// Brings a loaded page to rest before anything measures it. Real sites hide sections until
// they are scrolled into view and fade content in after load; measuring straight after the
// load event sees those sections as transparent and catches text mid-fade.
//
// 1. Scrolls to the bottom one screen at a time, pausing at each so scroll-triggered reveals
//    (IntersectionObserver, scroll listeners) run. Stops after maxSteps screens on pages that
//    keep growing.
// 2. Scrolls back to the top.
// 3. Waits for every running CSS animation and transition that has an end, up to
//    animationBudgetMs.
// 4. Pauses animations that never end (spinners, marquees), so every screenshot sees the
//    same frame.
//
// Animations driven from script with requestAnimationFrame are invisible to
// document.getAnimations(), so this cannot wait for them.
async ({ maxSteps, stepPauseMs, animationBudgetMs }) => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Two frames: one for the page's callbacks to change styles, one for those changes to start
  // their transitions.
  const settleFrames = async () => {
    await frame();
    await frame();
  };
  const root = document.scrollingElement || document.documentElement;
  // 'instant' overrides a page's scroll-behavior: smooth, which would otherwise animate each
  // step and leave scrollTop unchanged when it is read straight after.
  const scrollTo = (top) => window.scrollTo({ top, left: 0, behavior: 'instant' });

  let scrollSteps = 0;
  let reachedBottom = false;
  for (;;) {
    await settleFrames();
    await pause(stepPauseMs);
    if (root.scrollTop + window.innerHeight >= root.scrollHeight - 1) {
      reachedBottom = true;
      break;
    }
    if (scrollSteps === maxSteps) {
      break;
    }
    const before = root.scrollTop;
    scrollTo(before + window.innerHeight);
    scrollSteps++;
    if (root.scrollTop === before) {
      // The page did not move: it does not scroll at the root (overflow: hidden, for example).
      reachedBottom = true;
      break;
    }
  }
  scrollTo(0);
  await settleFrames();

  const endless = (animation) => {
    const timing = animation.effect && animation.effect.getComputedTiming();
    return Boolean(timing) && timing.endTime === Infinity;
  };
  const running = () => document.getAnimations().filter((a) => a.playState === 'running');

  const deadline = performance.now() + animationBudgetMs;
  let unfinished = running().filter((a) => !endless(a));
  while (unfinished.length > 0) {
    const left = deadline - performance.now();
    if (left <= 0) {
      break;
    }
    await Promise.race([Promise.all(unfinished.map((a) => a.finished.catch(() => undefined))), pause(left)]);
    // An animation that finishes can start another (a class change, a chained keyframe).
    await settleFrames();
    unfinished = running().filter((a) => !endless(a));
  }

  const endlessOnes = running().filter(endless);
  endlessOnes.forEach((a) => a.pause());

  return {
    scrollSteps,
    reachedBottom,
    animationsStillRunning: unfinished.length,
    endlessAnimationsPaused: endlessOnes.length,
  };
}
