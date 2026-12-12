/* global AudioWorkletProcessor, registerProcessor */
// Mic tap for voice typing: posts each mono frame to the page. Served from the app's own
// origin so the CSP can stay strict (no blob: scripts).
class SlateMic extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) this.port.postMessage(input[0].slice(0));
    return true;
  }
}
registerProcessor('slate-mic', SlateMic);
