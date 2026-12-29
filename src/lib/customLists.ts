import { CustomList, ListFolder } from '../types';

export function makeLocalId(prefix: 'fld' | 'lst'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Returns a Set containing `folderId` and all of its nested descendant folder IDs.
 * Guarded against accidental cycles.
 */
export function getSubtreeFolderIds(folders: ListFolder[], rootFolderId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parentId) continue;
    const arr = childrenByParent.get(f.parentId);
    if (arr) arr.push(f.id);
    else childrenByParent.set(f.parentId, [f.id]);
  }
  const result = new Set<string>();
  const stack = [rootFolderId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (result.has(cur)) continue;
    result.add(cur);
    const children = childrenByParent.get(cur);
    if (children) {
      for (const cid of children) stack.push(cid);
    }
  }
  return result;
}

/**
 * Returns true if `targetParentId` is the same as `folderId` or inside its subtree.
 */
export function wouldCreateFolderCycle(
  folders: ListFolder[],
  folderId: string,
  targetParentId: string | null
): boolean {
  if (!targetParentId) return false;
  if (targetParentId === folderId) return true;
  return getSubtreeFolderIds(folders, folderId).has(targetParentId);
}

/**
 * Builds breadcrumb segments from root down to `folderId`.
 */
export function getFolderBreadcrumb(folders: ListFolder[], folderId: string | null): ListFolder[] {
  if (!folderId) return [];
  const byId = new Map<string, ListFolder>();
  for (const f of folders) byId.set(f.id, f);
  const path: ListFolder[] = [];
  const visited = new Set<string>();
  let cur: ListFolder | undefined = byId.get(folderId);
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

export function getFolderPathLabel(folders: ListFolder[], folderId: string | null): string {
  const trail = getFolderBreadcrumb(folders, folderId);
  return trail.map((f) => f.name).join(' / ');
}

/**
 * Computes recursive total card count (sum of entryIds across valid cards) and list count for every folder.
 */
export function computeFolderStats(
  folders: ListFolder[],
  lists: CustomList[],
  validEntryIds?: Set<string>
): Map<string, { cardCount: number; listCount: number }> {
  const childrenByParent = new Map<string, string[]>();
  const directCardsByFolder = new Map<string, number>();
  const directListsByFolder = new Map<string, number>();

  for (const f of folders) {
    if (f.parentId) {
      const arr = childrenByParent.get(f.parentId);
      if (arr) arr.push(f.id);
      else childrenByParent.set(f.parentId, [f.id]);
    }
  }

  for (const l of lists) {
    if (!l.folderId) continue;
    const count = validEntryIds
      ? l.entryIds.reduce((acc, id) => acc + (validEntryIds.has(id) ? 1 : 0), 0)
      : l.entryIds.length;
    directCardsByFolder.set(l.folderId, (directCardsByFolder.get(l.folderId) || 0) + count);
    directListsByFolder.set(l.folderId, (directListsByFolder.get(l.folderId) || 0) + 1);
  }

  const memo = new Map<string, { cardCount: number; listCount: number }>();
  const visit = (id: string, visiting: Set<string>): { cardCount: number; listCount: number } => {
    const cached = memo.get(id);
    if (cached) return cached;
    if (visiting.has(id)) return { cardCount: 0, listCount: 0 };
    visiting.add(id);
    let cardCount = directCardsByFolder.get(id) || 0;
    let listCount = directListsByFolder.get(id) || 0;
    const children = childrenByParent.get(id);
    if (children) {
      for (const cid of children) {
        const sub = visit(cid, visiting);
        cardCount += sub.cardCount;
        listCount += sub.listCount;
      }
    }
    visiting.delete(id);
    const res = { cardCount, listCount };
    memo.set(id, res);
    return res;
  };

  for (const f of folders) {
    visit(f.id, new Set());
  }
  return memo;
}

/**
 * Returns a flattened sorted list of folders with indentation depth for dropdowns and pickers.
 */
export function flattenFolderTree(
  folders: ListFolder[],
  excludeIds?: Set<string>
): { folder: ListFolder; depth: number; path: string }[] {
  const byParent = new Map<string | null, ListFolder[]>();
  const validIds = new Set(folders.map((f) => f.id));

  for (const f of folders) {
    if (excludeIds?.has(f.id)) continue;
    const parentKey = f.parentId && validIds.has(f.parentId) && !excludeIds?.has(f.parentId) ? f.parentId : null;
    const arr = byParent.get(parentKey);
    if (arr) arr.push(f);
    else byParent.set(parentKey, [f]);
  }

  for (const arr of byParent.values()) {
    arr.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }

  const out: { folder: ListFolder; depth: number; path: string }[] = [];
  const walk = (parentId: string | null, depth: number, prefix: string, seen: Set<string>) => {
    const kids = byParent.get(parentId) || [];
    for (const f of kids) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const path = prefix ? `${prefix} / ${f.name}` : f.name;
      out.push({ folder: f, depth, path });
      walk(f.id, depth + 1, path, seen);
    }
  };

  walk(null, 0, '', new Set());
  return out;
}

/**
 * Repairs any folder cycle or dangling parentId/folderId after merge imports.
 */
export function normalizeFolderHierarchy(
  folders: ListFolder[],
  lists: CustomList[]
): { folders: ListFolder[]; lists: CustomList[] } {
  const validFolderIds = new Set(folders.map((f) => f.id));
  const cleanFolders = folders.map((f) => ({
    ...f,
    parentId: f.parentId && f.parentId !== f.id && validFolderIds.has(f.parentId) ? f.parentId : null,
  }));

  // Break any cycle by resetting offending parentId to null
  const byId = new Map(cleanFolders.map((f) => [f.id, f]));
  for (const f of cleanFolders) {
    const seen = new Set<string>([f.id]);
    let parentId = f.parentId;
    while (parentId) {
      if (seen.has(parentId)) {
        f.parentId = null;
        break;
      }
      seen.add(parentId);
      parentId = byId.get(parentId)?.parentId || null;
    }
  }

  const cleanLists = lists.map((l) => ({
    ...l,
    folderId: l.folderId && validFolderIds.has(l.folderId) ? l.folderId : null,
  }));

  return { folders: cleanFolders, lists: cleanLists };
}

export function getListValidCardCount(list: CustomList, validEntryIds: Set<string>): number {
  let count = 0;
  for (const id of list.entryIds) {
    if (validEntryIds.has(id)) count += 1;
  }
  return count;
}
