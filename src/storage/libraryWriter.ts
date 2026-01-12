import { LibraryEntry, Trade } from './db';

export type LibraryPaths = {
  raw?: string;
  thumb?: string;
  export?: string;
  json?: string;
};

const ensureDirectory = async (root: FileSystemDirectoryHandle, segments: string[]) => {
  let current = root;
  for (const segment of segments) {
    current = await current.getDirectoryHandle(segment, { create: true });
  }
  return current;
};

const writeBlobFile = async (
  dir: FileSystemDirectoryHandle,
  fileName: string,
  blob: Blob
) => {
  const handle = await dir.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
  return handle;
};

const writeTextFile = async (
  dir: FileSystemDirectoryHandle,
  fileName: string,
  contents: string
) => {
  const handle = await dir.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  await writable.write(contents);
  await writable.close();
  return handle;
};

const formatDateParts = (trade: Trade) => {
  const date = trade.date
    ? new Date(`${trade.date}T00:00:00Z`)
    : new Date(trade.createdAt || Date.now());
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const dayStamp = `${year}-${month}-${day}`;
  return { year: String(year), dayStamp };
};

const buildRelativePath = (segments: string[], fileName: string) =>
  [...segments, fileName].join('/');

export const writeLibraryBundle = async (params: {
  entry: LibraryEntry;
  trade: Trade;
  rawBlob?: Blob;
  thumbBlob?: Blob | null;
  exportBlob?: Blob;
  metadata: Record<string, unknown>;
}) => {
  const { entry, trade, rawBlob, thumbBlob, exportBlob, metadata } = params;
  const { year, dayStamp } = formatDateParts(trade);
  const dirSegments = [year, dayStamp];
  const dir = await ensureDirectory(entry.handle, dirSegments);
  const base = `trade_${trade.id}`;

  const paths: LibraryPaths = {};

  if (rawBlob) {
    const rawName = `${base}_raw.webm`;
    await writeBlobFile(dir, rawName, rawBlob);
    paths.raw = buildRelativePath(dirSegments, rawName);
  }

  if (thumbBlob) {
    const thumbName = `${base}_thumb.jpg`;
    await writeBlobFile(dir, thumbName, thumbBlob);
    paths.thumb = buildRelativePath(dirSegments, thumbName);
  }

  const jsonName = `${base}.json`;
  await writeTextFile(dir, jsonName, JSON.stringify(metadata, null, 2));
  paths.json = buildRelativePath(dirSegments, jsonName);

  if (exportBlob) {
    const exportName = `${base}_export.mp4`;
    await writeBlobFile(dir, exportName, exportBlob);
    paths.export = buildRelativePath(dirSegments, exportName);
  }

  return paths;
};

export const getLibraryFileHandle = async (
  entry: LibraryEntry,
  relativePath: string
) => {
  const parts = relativePath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) {
    throw new Error('Invalid library path');
  }
  let dir = entry.handle;
  for (const segment of parts) {
    dir = await dir.getDirectoryHandle(segment);
  }
  return dir.getFileHandle(fileName);
};

export const readLibraryFileBlob = async (
  entry: LibraryEntry,
  relativePath: string
) => {
  const fileHandle = await getLibraryFileHandle(entry, relativePath);
  return await fileHandle.getFile();
};
