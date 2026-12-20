/**
 * Extract normalized [0..1] amplitude peaks from a media URL for timeline waveform rendering.
 */
export async function extractWaveformPeaks(url: string, bucketCount = 120): Promise<number[]> {
  try {
    const resp = await fetch(url);
    const arr = await resp.arrayBuffer();
    const ctx = new AudioContext();
    const audioBuf = await ctx.decodeAudioData(arr);
    await ctx.close();

    const ch = audioBuf.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(ch.length / bucketCount));
    const peaks: number[] = [];
    let maxPeak = 0.001;

    for (let i = 0; i < bucketCount; i++) {
      const start = i * blockSize;
      const end = Math.min(ch.length, start + blockSize);
      let peak = 0;
      for (let j = start; j < end; j += Math.max(1, Math.floor(blockSize / 64))) {
        const v = Math.abs(ch[j]);
        if (v > peak) peak = v;
      }
      peaks.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }

    return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
  } catch {
    return [];
  }
}
