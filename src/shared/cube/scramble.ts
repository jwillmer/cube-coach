/** A random-state 3x3x3 scramble (WCA style), e.g. "R2 U' F …". Works in browser and Node. */
export async function randomScramble(): Promise<string> {
  // Loaded on demand: the search code is large and only needed when scrambling.
  const [{ randomScrambleForEvent }, { setSearchDebug }] = await Promise.all([
    import('cubing/scramble'),
    import('cubing/search'),
  ]);
  setSearchDebug({ logPerf: false }); // cubing.js logs search timings to the console by default
  const alg = await randomScrambleForEvent('333');
  return alg.toString();
}
