/* Self-contained paper sound, including when the book is opened offline. */
(function (global) {
  'use strict';

  var AudioContext = global.AudioContext || global.webkitAudioContext;
  var preferenceKey = 'lexianghui.2027.flipSound';
  var enabled = true;
  var context = global.bookOpeningAudio;
  delete global.bookOpeningAudio;
  var turningPage;
  var currentSource;
  var resumePromise;
  var requestId = 0;

  try { enabled = global.localStorage.getItem(preferenceKey) !== 'off'; } catch (e) {}

  function makePaperSound(ac) {
    var duration = 0.34;
    var buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * duration), ac.sampleRate);
    var data = buffer.getChannelData(0);
    var low = 0;
    var high = 0;
    var peak = 0;
    var seed = 2027;
    // Two strokes: the sheet lifts and brushes the pages underneath it.
    for (var i = 0; i < data.length; i++) {
      var t = i / ac.sampleRate;
      seed = (1664525 * seed + 1013904223) >>> 0;
      var noise = seed / 2147483648 - 1;
      var brightness = 1500 + 2100 * Math.sin(Math.PI * t / duration);
      low += (1 - Math.exp(-2 * Math.PI * 360 / ac.sampleRate)) * (noise - low);
      high += (1 - Math.exp(-2 * Math.PI * brightness / ac.sampleRate)) * (noise - high);
      var lift = 0.63 * Math.exp(-Math.pow((t - 0.09) / 0.046, 2));
      var settle = Math.exp(-Math.pow((t - 0.205) / 0.051, 2));
      data[i] = (high - low) * (lift + settle) * Math.sin(Math.PI * t / duration);
      peak = Math.max(peak, Math.abs(data[i]));
    }
    for (var j = 0; j < data.length; j++) data[j] *= 0.72 / peak;
    return buffer;
  }

  function unlock() {
    if (!enabled || !AudioContext) return;
    if (!context) {
      try { context = new AudioContext(); } catch (e) { return; }
    }
    if (context.state !== 'running' && !resumePromise) {
      resumePromise = context.resume().then(function () {
        resumePromise = null;
      }, function () {
        resumePromise = null;
      });
    }
  }

  function stopCurrent() {
    if (currentSource) {
      currentSource.stop();
      currentSource = null;
    }
  }

  function playFlip() {
    if (!enabled || !context) return;
    var id = ++requestId;
    var requested = Date.now();
    function play() {
      if (!enabled || id !== requestId || context.state !== 'running' || Date.now() - requested > 500) return;
      if (!turningPage) turningPage = makePaperSound(context);
      stopCurrent();
      var source = context.createBufferSource();
      source.buffer = turningPage;
      source.playbackRate.value = 0.96 + Math.random() * 0.08;
      source.connect(context.destination);
      source.onended = function () {
        source.disconnect();
        if (currentSource === source) currentSource = null;
      };
      currentSource = source;
      source.start();
    }
    if (context.state === 'running') play();
    else if (resumePromise) resumePromise.then(play);
  }

  function setEnabled(value) {
    enabled = !!value;
    requestId++;
    if (enabled) unlock();
    else stopCurrent();
    try { global.localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch (e) {}
    return enabled;
  }

  // The page-turn library reports navigation after the gesture and animation.
  // Unlock directly inside touch, mouse or keyboard activation, including iOS.
  function onGesture(event) {
    if (!event.isTrusted || (event.type === 'pointerdown' && event.pointerType !== 'mouse')) return;
    if (!(event.target.closest && event.target.closest('#btnSound'))) unlock();
  }
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (type) {
    document.addEventListener(type, onGesture, { capture: true, passive: true });
  });

  global.FlipSound = {
    isEnabled: function () { return enabled; },
    setEnabled: setEnabled,
    toggle: function () { return setEnabled(!enabled); },
    playFlip: playFlip
  };
})(window);
