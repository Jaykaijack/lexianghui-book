/* Web Audio 合成轻柔纸张翻页声，零外部音频文件依赖 */
(function (global) {
  'use strict';

  var AudioCtx = global.AudioContext || global.webkitAudioContext;
  var ctx = null;
  var enabled = true;

  function ensureContext() {
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function playFlip() {
    if (!enabled) return;
    var ac = ensureContext();
    if (!ac) return;
    try {
      var duration = 0.14;
      var sampleRate = ac.sampleRate;
      var length = Math.floor(sampleRate * duration);
      var buffer = ac.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i++) {
        var t = i / length;
        var env = Math.sin(Math.PI * t) * Math.pow(1 - t, 1.4);
        data[i] = (Math.random() * 2 - 1) * env * 0.22;
      }
      var source = ac.createBufferSource();
      source.buffer = buffer;

      var filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, ac.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2600, ac.currentTime + duration);
      filter.Q.value = 1.1;

      var gain = ac.createGain();
      gain.gain.setValueAtTime(0.35, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ac.currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      source.start();
    } catch (e) {
      // Ignore autoplay restrictions before user gesture
    }
  }

  global.FlipSound = {
    isEnabled: function () {
      return enabled;
    },
    setEnabled: function (val) {
      enabled = !!val;
      if (enabled) ensureContext();
    },
    toggle: function () {
      enabled = !enabled;
      if (enabled) ensureContext();
      return enabled;
    },
    playFlip: playFlip
  };
})(window);
