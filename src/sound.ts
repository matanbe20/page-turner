let context: AudioContext | undefined;

/** A short paper rustle made from filtered noise, so no audio file is needed. */
export function playPageTurn(): void {
  try {
    context ??= new AudioContext();
    void context.resume();
    const length = 0.42;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * length), rate);
    const data = buffer.getChannelData(0);
    let crackle = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      if (i % 90 === 0) crackle = 0.45 + Math.random() * 0.55;
      const swell = Math.sin(Math.PI * Math.pow(t, 0.6)) ** 2;
      const landing = Math.exp(-(((t - 0.82) / 0.05) ** 2)) * 0.6;
      data[i] = (Math.random() * 2 - 1) * (swell * crackle * 0.55 + landing);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.6;
    band.frequency.setValueAtTime(1700 + Math.random() * 500, context.currentTime);
    band.frequency.linearRampToValueAtTime(3600, context.currentTime + length * 0.6);
    band.frequency.linearRampToValueAtTime(1300, context.currentTime + length);
    const gain = context.createGain();
    gain.gain.value = 0.22;
    source.connect(band).connect(gain).connect(context.destination);
    source.start();
  } catch {
    // Sound is optional.
  }
}
