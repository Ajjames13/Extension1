import { db, LibraryEntry } from './db';

const LIBRARY_ID = 'root';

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
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    return await setLibraryEntry(handle);
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return null;
    }
    throw error;
  }
};

export const ensureLibraryEntry = async (): Promise<LibraryEntry | null> => {
  const entry = await getLibraryEntry();
  if (!entry) return null;

  const permission = await entry.handle.queryPermission({ mode: 'readwrite' });
  if (permission === 'granted') return entry;

  const requested = await entry.handle.requestPermission({ mode: 'readwrite' });
  if (requested === 'granted') return entry;

  return null;
};
