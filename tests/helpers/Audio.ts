/** Records what the mixer sets, in place of a real AudioContext */
class FakeParam {
  value = 0;
  setValueAtTime(value: number): void { this.value = value; }
}

class FakeNode {
  target: FakeNode | null = null;
  buffer: unknown = null;
  constructor(readonly kind: 'tone' | 'noise' | 'gain') {}
  gain = new FakeParam();
  frequency = new FakeParam();
  playbackRate = new FakeParam();
  connect(target: FakeNode): void { this.target = target; }
  start(): void {}
}

export class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  state = 'suspended';
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode('gain');
  sources: FakeNode[] = [];

  constructor() { FakeAudioContext.last = this; }
  createOscillator() { return this.source('tone'); }
  createBufferSource() { return this.source('noise'); }
  createGain() { return new FakeNode('gain'); }
  createBuffer(_: number, length: number) {
    const samples = new Float32Array(length);
    return { getChannelData: () => samples };
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }

  private source(kind: 'tone' | 'noise') {
    const node = new FakeNode(kind);
    this.sources.push(node);
    return node;
  }

  /** What comes out now: sources that are connected and not muted */
  heard() {
    if (this.state !== 'running') return [];
    return this.sources
      .filter(s => s.target?.target === this.destination && s.target.gain.value > 0)
      .map(s => ({ kind: s.kind, level: s.target!.gain.value, hz: s.frequency.value, rate: s.playbackRate.value, buffer: s.buffer }));
  }
}
