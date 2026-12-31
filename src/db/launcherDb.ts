import * as SQLite from 'expo-sqlite';
import type { InstalledApp } from '../../modules/launcher-core';

export interface FavoriteRecord {
  id: string;
  packageName: string;
  activityName: string;
  userHandle: number;
  sortOrder: number;
  addedAt: number;
}

export interface StoredWidgetRecord {
  appWidgetId: number;
  label: string;
  provider: string;
  minHeight: number;
  sortOrder: number;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('homeui_launcher.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS favorites (
          id TEXT PRIMARY KEY NOT NULL,
          package_name TEXT NOT NULL,
          activity_name TEXT NOT NULL,
          user_handle REAL NOT NULL,
          sort_order INTEGER NOT NULL,
          added_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS preferences (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS popup_folders (
          parent_app_id TEXT NOT NULL,
          child_app_id TEXT NOT NULL,
          sort_order INTEGER NOT NULL,
          PRIMARY KEY (parent_app_id, child_app_id)
        );
        CREATE TABLE IF NOT EXISTS launcher_widgets (
          app_widget_id INTEGER PRIMARY KEY NOT NULL,
          label TEXT NOT NULL,
          provider TEXT NOT NULL,
          min_height INTEGER NOT NULL,
          sort_order INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS mindful_apps (
          app_id TEXT PRIMARY KEY NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function getFavorites(): Promise<FavoriteRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    package_name: string;
    activity_name: string;
    user_handle: number;
    sort_order: number;
    added_at: number;
  }>(
    'SELECT id, package_name, activity_name, user_handle, sort_order, added_at FROM favorites ORDER BY sort_order ASC, added_at ASC'
  );

  return rows.map((row) => ({
    id: row.id,
    packageName: row.package_name,
    activityName: row.activity_name,
    userHandle: row.user_handle,
    sortOrder: row.sort_order,
    addedAt: row.added_at,
  }));
}

export async function addFavorite(app: InstalledApp): Promise<void> {
  const db = await getDb();
  const maxRow = await db.getFirstAsync<{ maxOrder: number | null }>(
    'SELECT MAX(sort_order) AS maxOrder FROM favorites'
  );
  const nextOrder = (maxRow?.maxOrder ?? -1) + 1;

  await db.runAsync(
    `INSERT OR IGNORE INTO favorites (id, package_name, activity_name, user_handle, sort_order, added_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    app.id,
    app.packageName,
    app.activityName,
    app.userHandle,
    nextOrder,
    Date.now()
  );
}

export async function removeFavorite(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM favorites WHERE id = ?', id);
}

export async function saveFavoriteOrder(orderedIds: string[]): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (let index = 0; index < orderedIds.length; index++) {
      await db.runAsync(
        'UPDATE favorites SET sort_order = ? WHERE id = ?',
        index,
        orderedIds[index]
      );
    }
  });
}

export async function getAllPopupFolderEntries(): Promise<
  Record<string, string[]>
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    parent_app_id: string;
    child_app_id: string;
  }>(
    'SELECT parent_app_id, child_app_id FROM popup_folders ORDER BY sort_order ASC, child_app_id ASC'
  );
  const grouped: Record<string, string[]> = {};
  for (const row of rows) {
    if (!grouped[row.parent_app_id]) {
      grouped[row.parent_app_id] = [];
    }
    grouped[row.parent_app_id].push(row.child_app_id);
  }
  return grouped;
}

export async function addPopupFolderApp(
  parentAppId: string,
  childAppId: string
): Promise<void> {
  const db = await getDb();
  const maxRow = await db.getFirstAsync<{ maxOrder: number | null }>(
    'SELECT MAX(sort_order) AS maxOrder FROM popup_folders WHERE parent_app_id = ?',
    parentAppId
  );
  const nextOrder = (maxRow?.maxOrder ?? -1) + 1;
  await db.runAsync(
    `INSERT OR IGNORE INTO popup_folders (parent_app_id, child_app_id, sort_order)
     VALUES (?, ?, ?)`,
    parentAppId,
    childAppId,
    nextOrder
  );
}

export async function removePopupFolderApp(
  parentAppId: string,
  childAppId: string
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'DELETE FROM popup_folders WHERE parent_app_id = ? AND child_app_id = ?',
    parentAppId,
    childAppId
  );
}

export async function getBoundWidgets(): Promise<StoredWidgetRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    app_widget_id: number;
    label: string;
    provider: string;
    min_height: number;
    sort_order: number;
  }>(
    'SELECT app_widget_id, label, provider, min_height, sort_order FROM launcher_widgets ORDER BY sort_order ASC, app_widget_id ASC'
  );
  return rows.map((row) => ({
    appWidgetId: row.app_widget_id,
    label: row.label,
    provider: row.provider,
    minHeight: row.min_height,
    sortOrder: row.sort_order,
  }));
}

export async function addBoundWidget(
  widget: Omit<StoredWidgetRecord, 'sortOrder'>
): Promise<void> {
  const db = await getDb();
  const maxRow = await db.getFirstAsync<{ maxOrder: number | null }>(
    'SELECT MAX(sort_order) AS maxOrder FROM launcher_widgets'
  );
  const nextOrder = (maxRow?.maxOrder ?? -1) + 1;
  await db.runAsync(
    `INSERT OR REPLACE INTO launcher_widgets (app_widget_id, label, provider, min_height, sort_order)
     VALUES (?, ?, ?, ?, ?)`,
    widget.appWidgetId,
    widget.label,
    widget.provider,
    widget.minHeight,
    nextOrder
  );
}

export async function removeBoundWidget(appWidgetId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'DELETE FROM launcher_widgets WHERE app_widget_id = ?',
    appWidgetId
  );
}

export async function getMindfulAppIds(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ app_id: string }>(
    'SELECT app_id FROM mindful_apps'
  );
  return rows.map((r) => r.app_id);
}

export async function addMindfulApp(appId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR IGNORE INTO mindful_apps (app_id) VALUES (?)',
    appId
  );
}

export async function removeMindfulApp(appId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM mindful_apps WHERE app_id = ?', appId);
}

export async function getPreference(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM preferences WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function setPreference(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO preferences (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}
