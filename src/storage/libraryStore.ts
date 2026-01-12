import { db, LibraryEntry } from './db';

const LIBRARY_ID = 'root';

type PermissionedDirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission: (descriptor?: FileSystemHandlePermissionDescriptor) => Promise<PermissionState>;
  requestPermission: (descriptor?: FileSystemHandlePermissionDescriptor) => Promise<PermissionState>;
};

export const isFileSystemAccessSupported = () =>
  typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

const supportsPermissions = (
  handle: FileSystemDirectoryHandle
): handle is PermissionedDirectoryHandle =>
  typeof handle.queryPermission === 'function' &&
  typeof handle.requestPermission === 'function';

export const getLibraryPermissionState = async (
  entry: LibraryEntry,
  mode: FileSystemHandlePermissionDescriptor['mode'] = 'readwrite'
): Promise<PermissionState | 'unknown'> => {
  if (!supportsPermissions(entry.handle)) return 'unknown';
  return entry.handle.queryPermission({ mode });
};

export const requestLibraryPermissionState = async (
  entry: LibraryEntry,
  mode: FileSystemHandlePermissionDescriptor['mode'] = 'readwrite'
): Promise<PermissionState | 'unknown'> => {
  if (!supportsPermissions(entry.handle)) return 'unknown';
  return entry.handle.requestPermission({ mode });
};

export const getLibraryEntry = async (): Promise<LibraryEntry | undefined> => {
  return db.library.get(LIBRARY_ID);
};

export const setLibraryEntry = async (handle: FileSystemDirectoryHandle) => {
  const entry: LibraryEntry = {
    id: LIBRARY_ID,
    handle,
    name: handle.name || 'Library',
    updatedAt: new Date().toISOString()
  };
  await db.library.put(entry);
  return entry;
};

export const requestLibraryEntry = async (): Promise<LibraryEntry | null> => {
  if (!isFileSystemAccessSupported()) {
    return null;
  }
  const picker = window.showDirectoryPicker;
  if (!picker) {
    return null;
  }
  try {
    const handle = await picker({ mode: 'readwrite' });
    return await setLibraryEntry(handle);
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return null;
    }
    throw error;
  }
};

export const ensureLibraryEntry = async (): Promise<LibraryEntry | null> => {
  if (!isFileSystemAccessSupported()) {
    return null;
  }
  const entry = await getLibraryEntry();
  if (!entry) return null;

  if (!supportsPermissions(entry.handle)) {
    return entry;
  }

  const permission = await entry.handle.queryPermission({ mode: 'readwrite' });
  if (permission === 'granted') return entry;

  const requested = await entry.handle.requestPermission({ mode: 'readwrite' });
  if (requested === 'granted') return entry;

  return null;
};
