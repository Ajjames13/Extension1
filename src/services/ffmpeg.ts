import { FFmpeg } from '@ffmpeg/ffmpeg';

type ReadFileResult = Awaited<ReturnType<FFmpeg['readFile']>>;

export class VideoProcessor {
  private ffmpeg: FFmpeg;
  private loaded: boolean = false;

  constructor() {
    this.ffmpeg = new FFmpeg();
  }

  async load() {
    if (this.loaded) return;

    const runtimeBase =
      typeof chrome !== 'undefined' && chrome?.runtime?.getURL
        ? chrome.runtime.getURL('ffmpeg')
        : '/ffmpeg';
    const baseURL = runtimeBase.replace(/\/$/, '');

    // Load packaged core/wasm to comply with extension CSP.
    await this.ffmpeg.load({
      coreURL: `${baseURL}/ffmpeg-core.js`,
      wasmURL: `${baseURL}/ffmpeg-core.wasm`,
      classWorkerURL: `${baseURL}/ffmpeg-worker.js`
    });
    
    this.loaded = true;
    console.log('>> FFmpeg Loaded');
  }

  async processClip(
    blob: Blob, 
    options: { trimStart: number; trimEnd: number; speed: number; preset: string; expectedDurationSec?: number },
    onProgress: (progress: number) => void
  ): Promise<Blob> {
    if (!this.loaded) await this.load();

    const { trimStart, trimEnd, speed, preset, expectedDurationSec } = options;
    const inputName = 'input.webm';
    const outputName = 'output.mp4';

    // 1. Write file to memory
    await this.ffmpeg.writeFile(inputName, await fetchFile(blob));

    // 2. Build Filter Complex
    const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
    let filters = `[0:v]trim=start=${trimStart}:end=${trimEnd},setpts=${1 / safeSpeed}*PTS`;

    // Presets (Simple cropping for MVP)
    if (preset === '9:16') {
      filters += `,crop=ih*(9/16):ih`;
    } else if (preset === '4:5') {
      filters += `,crop=ih*(4/5):ih`;
    }

    filters += `[out]`;

    // 3. Run Command
    const handleProgress = ({ progress, time }: { progress: number; time: number }) => {
      let ratio = progress;
      if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) {
        const expectedUs =
          Number.isFinite(expectedDurationSec) && expectedDurationSec > 0
            ? expectedDurationSec * 1_000_000
            : NaN;
        if (Number.isFinite(time) && Number.isFinite(expectedUs) && expectedUs > 0) {
          ratio = time / expectedUs;
        }
      }
      if (!Number.isFinite(ratio)) return;
      const clamped = Math.min(1, Math.max(0, ratio));
      onProgress(clamped);
    };

    this.ffmpeg.on('progress', handleProgress);

    try {
      await this.ffmpeg.exec([
        '-i', inputName,
        '-filter_complex', filters,
        '-map', '[out]',
        '-c:v', 'libx264', // H.264 is safest for social
        '-preset', 'veryfast',
        '-crf', '28',
        outputName
      ]);
    } finally {
      this.ffmpeg.off('progress', handleProgress);
    }

    // 4. Read Result
    const data = await this.ffmpeg.readFile(outputName);
    const normalized = normalizeReadFileData(data);
    return new Blob([normalized], { type: 'video/mp4' });
  }
}

const isArrayBuffer = (value: unknown): value is ArrayBuffer =>
  typeof value === 'object' && value !== null && value instanceof ArrayBuffer;

const normalizeReadFileData = (data: ReadFileResult): ArrayBuffer => {
  if (typeof data === 'string') {
    return new TextEncoder().encode(data).buffer;
  }

  const view = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : isArrayBuffer(data)
      ? new Uint8Array(data)
      : null;

  if (!view) {
    console.error('Unexpected ffmpeg readFile result', data);
    throw new Error('Unsupported ffmpeg readFile result type.');
  }

  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
};

// Helper to convert Blob to Uint8Array for FFmpeg
async function fetchFile(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

export const videoProcessor = new VideoProcessor();
