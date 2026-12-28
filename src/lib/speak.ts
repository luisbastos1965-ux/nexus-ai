export function speak(text: string) {
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = synth.getVoices().filter((v) => v.lang.replace('_', '-') === 'pt-PT');
  const voice = voices.find((v) => /natural|neural|enhanced|premium/i.test(v.name)) ?? voices[0];

  const clean = text.replace(/\*\*|\*|#+ |\[[^\]]*\]/g, '').replace(/^- /gm, '');
  for (const sentence of clean.split(/(?<=[.!?:;])\s+|\n+/).filter(Boolean)) {
    const u = new SpeechSynthesisUtterance(sentence);
    u.lang = 'pt-PT';
    if (voice) u.voice = voice;
    u.rate = 0.95;
    synth.speak(u);
  }
}