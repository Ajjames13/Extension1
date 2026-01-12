import { db, Reflection } from "./db";

// Helper interface for creation payload
interface CreatePayload {
  title: string;
  body: string;
  tags: string[];
  images?: Array<{ name: string; dataUrl: string }>;
}

export const createReflection = async (data: CreatePayload) => {
  const now = new Date().toISOString();
  let body = data.body;

  if (data.images && data.images.length > 0) {
    try {
      const parsed = JSON.parse(data.body) as Record<string, unknown>;
      if (!Array.isArray(parsed.images)) {
        body = JSON.stringify(
          {
            ...parsed,
            images: data.images
          },
          null,
          2
        );
      }
    } catch {
      // Keep raw body if it's not valid JSON.
    }
  }

  const id = await db.reflections.add({
    title: data.title,
    body,
    tags: data.tags ?? [],
    createdAt: now,
    updatedAt: now
  } as Reflection);

  return id;
};

export const updateReflection = async (id: number, updates: Partial<Reflection>) => {
  await db.reflections.update(id, {
    ...updates,
    updatedAt: new Date().toISOString(),
  });
};

export const listReflections = async (): Promise<Reflection[]> => {
  return await db.reflections.orderBy("createdAt").reverse().toArray();
};

export const deleteReflection = async (id: number): Promise<void> => {
  await db.reflections.delete(id);
};

export const getReflection = async (id: number): Promise<Reflection | undefined> => {
  return await db.reflections.get(id);
};
