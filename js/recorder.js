// Records the canvas (and optionally the song) to a video file with the browser's MediaRecorder.
// Chrome, Edge and Safari can record MP4 (H.264) directly; Firefox records WebM. The local server (server.py)
// can also turn a recording into a clean MP4 or MOV with ffmpeg, when ffmpeg is installed.
const TYPES = {
  mp4: {
    video: ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4'],
    av: ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4'],
  },
  webm: {
    video: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
    av: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
  },
};
const supported = (list) => list.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';

/** The type this browser would record for 'mp4' or 'webm' (falls back to the other container), '' if unknown. */
export function pickType(container, withAudio) {
  const kind = withAudio ? 'av' : 'video';
  const other = container === 'mp4' ? 'webm' : 'mp4';
  return supported(TYPES[container][kind]) || supported(TYPES[other][kind]);
}

export class Recorder {
  /** container: 'mp4' or 'webm' (what to try first). */
  start(canvas, audioTrack, container = 'webm') {
    this.stream = canvas.captureStream(30);
    if (audioTrack) this.stream.addTrack(audioTrack);
    this.mime = pickType(container, !!audioTrack);
    const opts = { videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 192_000 };
    if (this.mime) opts.mimeType = this.mime;
    this.chunks = [];
    this.mr = new MediaRecorder(this.stream, opts);
    this.mr.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    const type = (this.mime || this.mr.mimeType || 'video/webm').split(';')[0];
    this.done = new Promise((resolve) => { this.mr.onstop = () => resolve(new Blob(this.chunks, { type })); });
    this.mr.start(500);
  }
  async stop() {
    if (this.mr.state !== 'inactive') this.mr.stop();
    const blob = await this.done;
    this.stream.getVideoTracks().forEach((t) => t.stop()); // the song track is reused next time
    return blob;
  }
}
