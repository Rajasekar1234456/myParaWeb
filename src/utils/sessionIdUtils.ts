import { v4 as uuidv4 } from 'uuid'

/** Generates a unique ID using UUID v4 */
export const generateId = (): string => uuidv4()

/**
 * Ensure every item has an `id` (string). If missing, one is generated.
 */
export function ensureIds<T extends { id?: string }>(
  items: T[] | null | undefined,
  idGenerator: () => string = generateId
): Array<T & { id: string }> {
  return (items ?? []).map((item) => ({
    ...item,
    id: item.id ?? idGenerator(),
  }))
}
