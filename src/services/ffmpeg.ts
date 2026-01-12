import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

type ReadFileResult = Awaited<ReturnType<FFmpeg['readFile']>>;

export class VideoProcessor {
  private ffmpeg: FFmpeg;
  private loaded: boolean = false;

  constructor() {
    this.ffmpeg = new FFmpeg();
  }

  async load() {
    if (this.loaded) return;

    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
    
    // Load WASM from CDN to avoid complex bundling in Extension for now
    await this.ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    
    this.loaded = true;
    console.log('>> FFmpeg Loaded');
  }

  async processClip(
    blob: Blob, 
    options: { trimStart: number; trimEnd: number; speed: number; preset: string },
    onProgress: (progress: number) => void
  ): Promise<Blob> {
    if (!this.loaded) await this.load();

    const { trimStart, trimEnd, speed, preset } = options;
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
    this.ffmpeg.on('progress', ({ progress }) => onProgress(progress));
    
    await this.ffmpeg.exec([
      '-i', inputName,
      '-filter_complex', filters,
      '-map', '[out]',
      '-c:v', 'libx264', // H.264 is safest for social
      '-preset', 'ultrafast', // Speed over compression size
      outputName
    ]);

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
