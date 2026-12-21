/**
 * Runs inside the page, before the game: notes what the game asks Web Audio to play. It watches the
 * browser's own API, so it does not depend on how the game makes its sounds.
 */
export function installEar() {
  const targets = new Map(); // Node -> nodes it plays into
  const values = new Map(); // AudioParam -> last value asked for
  const sources = [];
  const contexts = new Set();
  let frames = [];

  const wrap = (prototype, method, note) => {
    const original = prototype[method];
    prototype[method] = function (...args) {
      const result = original.apply(this, args);
      note.call(this, result, ...args);
      return result;
    };
  };
  for (const [method, kind] of [['createOscillator', 'tone'], ['createBufferSource', 'noise']]) {
    wrap(BaseAudioContext.prototype, method, function (node) {
      contexts.add(this);
      sources.push({ node, kind });
    });
  }
  wrap(AudioNode.prototype, 'connect', function (_, target) {
    targets.set(this, [...(targets.get(this) ?? []), target]);
  });
  for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
    wrap(AudioParam.prototype, method, function (_, value) { values.set(this, value); });
  }

  const valueOf = param => values.get(param) ?? param.value;
  /** How loud a node reaches the speakers */
  const loudness = node => {
    if (node === node.context.destination) return 1;
    const own = node instanceof GainNode ? valueOf(node.gain) : 1;
    return own === 0 ? 0 : own * (targets.get(node) ?? []).reduce((sum, t) => sum + (t instanceof AudioNode ? loudness(t) : 0), 0);
  };
  const audible = () => sources
    .filter(({ node }) => node.context.state === 'running')
    .map(({ node, kind }) => ({
      kind, level: loudness(node), hz: Math.round(valueOf(kind === 'tone' ? node.frequency : node.playbackRate) * 100) / 100,
    }))
    .filter(s => s.level > 0);

  window.__ear = {
    /** 'none' before the first key press */
    state: () => [...contexts].map(c => c.state).join() || 'none',
    audible,
    followFrames(uat) {
      const { step } = uat;
      uat.step = count => {
        for (let i = 0; i < count; i++) {
          step(1);
          frames.push(audible());
        }
      };
    },
    takeFrames() {
      const taken = frames;
      frames = [];
      return taken;
    },
  };
}
