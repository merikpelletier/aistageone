function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

function linearResample(data, fromRate, toRate) {
  if (fromRate === toRate) return data;
  const length = Math.max(1, Math.round((data.length * toRate) / fromRate));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = (i * fromRate) / toRate;
    const left = Math.floor(pos);
    const right = Math.min(data.length - 1, left + 1);
    const mix = pos - left;
    out[i] = data[left] * (1 - mix) + data[right] * mix;
  }
  return out;
}

export async function decodeMono(url, context, targetRate) {
  const response = url instanceof Blob ? new Response(url) : await fetch(url);
  if (!response.ok) throw new Error('Unable to load generated audio');
  const buffer = await context.decodeAudioData(await response.arrayBuffer());
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i += 1) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return linearResample(mono, buffer.sampleRate, targetRate);
}

export function wavFile(pcm, sampleRate) {
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  let byteOffset = 44;
  for (let i = 0; i < pcm.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(byteOffset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    byteOffset += 2;
  }
  return new File([buffer], 'fotoplay-audio-' + crypto.randomUUID() + '.wav', { type: 'audio/wav' });
}

const rate = 44100;
// Count complete quiet windows at the end only. Never trim the recorded audio itself.
export function trailingSilence(samples) {
  const width = Math.floor(rate / 100);
  for (let end = samples.length; end >= width; end -= width) {
    let sum = 0;
    for (let i = end - width; i < end; i++) sum += samples[i] * samples[i];
    if (sum / width > 0.0001) return (samples.length - end) / rate;
  }
  return 0;
}
export async function readTake(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const samples = await decodeMono(blob, ctx, rate);
    if (!samples.length) throw new Error('Empty recording');
    return { blob, samples, trailing_silence: trailingSilence(samples), duration: samples.length / rate };
  } finally {
    await ctx.close();
  }
}

// Build a local preview only. Mix from the original every time, never from a previous take.
export async function renderTakeMix(part, cues, signal) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const sample = (t) => Math.round(t * rate);
  try {
    const last = cues.at(-1);
    const length = sample(last.end + last.pause_after);
    if (!Number.isSafeInteger(length) || length < 1 || length > rate * 60 * 30)
      throw new Error('Invalid preview duration');
    const output = new Float32Array(length);
    let original;
    for (const cue of cues) {
      if (signal.aborted) return;
      let samples = cue.take?.samples;
      if (!samples && cue.original && part.narration_url && !part.audio_stale) {
        original ??= await decodeMono(part.narration_url, ctx, rate);
        const start = sample(cue.original.start),
          end = sample(cue.original.end);
        if (end > original.length + rate * 0.05) throw new Error('Missing voice');
        samples = original.subarray(start, end);
      }
      if (!samples) {
        const line = part.text_boxes.find((b) => b.id === cue.box_id);
        if (line?.audio_url && !line.audio_stale) {
          samples = await decodeMono(line.audio_url, ctx, rate);
          if (samples.length > sample(cue.duration) + 1) throw new Error('Missing timing');
        } else if (!cue.provisional || (!part.audio_stale && part.narration_url))
          throw new Error('Missing original');
      }
      if (samples) {
        const offset = sample(cue.start);
        output.set(samples.subarray(0, Math.min(sample(cue.end), length) - offset), offset);
      }
    }
    if (!signal.aborted) return wavFile(output, rate);
  } finally {
    await ctx.close();
  }
}
