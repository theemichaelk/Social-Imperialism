export type TabCatalogItem = {
  id: string;
  label: string;
  group?: string;
  locked?: boolean;
};

export type CustomTabItem = {
  id: string;
  label: string;
  group?: string;
  /** When clicked, switch to this built-in tab id */
  targetTabId?: string;
  href?: string;
};

export type TabLayoutStorage = {
  version: 1;
  order: string[];
  hidden: string[];
  collapsedGroups: string[];
  navCollapsed: boolean;
  groupOverrides: Record<string, string>;
  customTabs: CustomTabItem[];
};

const STORAGE_PREFIX = 'si-tab-layout:';

function uniqueStrings(values: readonly string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (typeof raw !== 'string' || !raw) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return out;
}

function dedupeCatalog(catalog: TabCatalogItem[]): TabCatalogItem[] {
  const seen = new Set<string>();
  const out: TabCatalogItem[] = [];
  for (const item of catalog) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function normalizeLabel(label: string | undefined): string {
  return String(label || '').trim().toLowerCase();
}

export function sanitizeTabLayout(
  catalog: TabCatalogItem[],
  layout: Partial<TabLayoutStorage> | null | undefined,
): TabLayoutStorage {
  const uniqueCatalog = dedupeCatalog(catalog);
  const catalogIds = new Set(uniqueCatalog.map((t) => t.id));
  const catalogById = new Map(uniqueCatalog.map((t) => [t.id, t]));
  const hidden = uniqueStrings(layout?.hidden).filter(
    (id) => catalogIds.has(id) && !catalogById.get(id)?.locked,
  );
  const hiddenSet = new Set(hidden);

  // Deduplicate custom tabs by id and drop shortcuts that duplicate an already-visible built-in tab
  const seenCustomIds = new Set<string>();
  const seenShortcutSignatures = new Set<string>();
  const customTabs: CustomTabItem[] = [];
  for (const raw of layout?.customTabs || []) {
    if (!raw?.id || seenCustomIds.has(raw.id) || catalogIds.has(raw.id)) continue;
    const normLabel = normalizeLabel(raw.label);
    if (!normLabel) continue;
    const target = raw.targetTabId?.trim() || undefined;
    if (target && catalogById.has(target) && !hiddenSet.has(target)) {
      const builtIn = catalogById.get(target)!;
      if (normalizeLabel(builtIn.label) === normLabel) continue;
    }
    const sig = `${normLabel}::${target || ''}::${raw.href || ''}`;
    if (seenShortcutSignatures.has(sig)) continue;
    seenShortcutSignatures.add(sig);
    seenCustomIds.add(raw.id);
    customTabs.push({
      ...raw,
      label: raw.label.trim(),
      targetTabId: target,
    });
  }

  const allIds = new Set([...catalogIds, ...seenCustomIds]);
  const order = uniqueStrings(layout?.order).filter((id) => allIds.has(id));
  const orderSet = new Set(order);

  uniqueCatalog.forEach((t) => {
    if (!orderSet.has(t.id) && !hiddenSet.has(t.id)) {
      order.push(t.id);
      orderSet.add(t.id);
    }
  });
  customTabs.forEach((t) => {
    if (!orderSet.has(t.id)) {
      order.push(t.id);
      orderSet.add(t.id);
    }
  });

  return {
    version: 1,
    order,
    hidden,
    collapsedGroups: uniqueStrings(layout?.collapsedGroups),
    navCollapsed: !!layout?.navCollapsed,
    groupOverrides: layout?.groupOverrides && typeof layout.groupOverrides === 'object' ? { ...layout.groupOverrides } : {},
    customTabs,
  };
}

export function defaultLayout(catalog: TabCatalogItem[]): TabLayoutStorage {
  const uniqueCatalog = dedupeCatalog(catalog);
  return {
    version: 1,
    order: uniqueCatalog.map((t) => t.id),
    hidden: [],
    collapsedGroups: [],
    navCollapsed: false,
    groupOverrides: {},
    customTabs: [],
  };
}

/** First-time layout: show only focus tabs; collapse advanced groups */
export function defaultFocusLayout(
  catalog: TabCatalogItem[],
  focusTabIds: string[],
  collapseGroups: string[] = [],
): TabLayoutStorage {
  const uniqueCatalog = dedupeCatalog(catalog);
  const uniqueFocusIds = uniqueStrings(focusTabIds);
  const focusSet = new Set(uniqueFocusIds);
  const hidden = uniqueCatalog
    .filter((t) => !t.locked && !focusSet.has(t.id))
    .map((t) => t.id);
  const focusOrder = uniqueFocusIds.filter((id) => uniqueCatalog.some((t) => t.id === id));
  const rest = uniqueCatalog.map((t) => t.id).filter((id) => !focusOrder.includes(id));
  return {
    version: 1,
    order: [...focusOrder, ...rest],
    hidden,
    collapsedGroups: uniqueStrings(collapseGroups),
    navCollapsed: false,
    groupOverrides: {},
    customTabs: [],
  };
}

export function loadTabLayout(
  pageId: string,
  catalog: TabCatalogItem[],
  focus?: { focusTabIds?: string[]; collapseGroups?: string[] },
): TabLayoutStorage {
  if (typeof window === 'undefined') {
    return focus?.focusTabIds?.length
      ? defaultFocusLayout(catalog, focus.focusTabIds, focus.collapseGroups)
      : defaultLayout(catalog);
  }
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${pageId}`);
    if (!raw) {
      return focus?.focusTabIds?.length
        ? defaultFocusLayout(catalog, focus.focusTabIds, focus.collapseGroups)
        : defaultLayout(catalog);
    }
    const parsed = JSON.parse(raw) as TabLayoutStorage;
    return sanitizeTabLayout(catalog, parsed);
  } catch {
    return defaultLayout(catalog);
  }
}

export function saveTabLayout(pageId: string, layout: TabLayoutStorage) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(`${STORAGE_PREFIX}${pageId}`, JSON.stringify(layout));
}

export function resolveVisibleTabs(
  catalog: TabCatalogItem[],
  layout: TabLayoutStorage,
): Array<TabCatalogItem & { custom?: boolean; targetTabId?: string; href?: string }> {
  const uniqueCatalog = dedupeCatalog(catalog);
  const catalogMap = new Map(uniqueCatalog.map((t) => [t.id, t]));
  const customMap = new Map((layout.customTabs || []).map((t) => [t.id, t]));
  const hiddenSet = new Set(layout.hidden || []);
  const seen = new Set<string>();
  const visibleIds: string[] = [];

  for (const id of layout.order || []) {
    if (!id || seen.has(id)) continue;
    if (customMap.has(id) || (catalogMap.has(id) && !hiddenSet.has(id))) {
      seen.add(id);
      visibleIds.push(id);
    }
  }

  return visibleIds.map((id) => {
    const custom = customMap.get(id);
    if (custom) {
      return {
        id: custom.id,
        label: custom.label,
        group: custom.group || 'Shortcuts',
        custom: true,
        targetTabId: custom.targetTabId,
        href: custom.href,
      };
    }
    const base = catalogMap.get(id)!;
    return {
      ...base,
      group: layout.groupOverrides[id] || base.group,
    };
  }).filter(Boolean);
}

export function groupVisibleTabs<T extends { id: string; group?: string }>(tabs: T[]): { group: string; tabs: T[] }[] {
  const groups: string[] = [];
  tabs.forEach((t) => {
    const g = t.group || 'General';
    if (!groups.includes(g)) groups.push(g);
  });
  return groups.map((group) => ({
    group,
    tabs: tabs.filter((t) => (t.group || 'General') === group),
  }));
}