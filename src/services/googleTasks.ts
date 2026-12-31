import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import {
  getLocalDateKey,
  getPreference,
  setPreference,
} from '../db/launcherDb';

export const GOOGLE_TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';

const PREF_GOOGLE_TASKS_CACHE = 'google_tasks_cache_v1';
const PREF_GOOGLE_USER_EMAIL = 'google_tasks_user_email_v1';

let isConfigured = false;
let lastAccessToken: string | null = null;

export interface GoogleTaskItem {
  id: string;
  taskListId: string;
  taskListTitle: string;
  title: string;
  completed: boolean;
  due: string;
  position: string;
}

interface CachedTasksPayload {
  dateKey: string;
  tasks: GoogleTaskItem[];
}

interface GoogleTaskListApi {
  id: string;
  title?: string;
}

interface GoogleTaskApi {
  id: string;
  title?: string;
  status?: 'needsAction' | 'completed';
  due?: string;
  deleted?: boolean;
  position?: string;
}

export function ensureGoogleSignInConfigured(): void {
  if (isConfigured) return;
  GoogleSignin.configure({
    scopes: [GOOGLE_TASKS_SCOPE],
  });
  isConfigured = true;
}

export function formatGoogleSignInError(error: unknown): string {
  if (isErrorWithCode(error)) {
    const rawMsg = error.message || '';
    if (
      error.code === '10' ||
      error.code === 'DEVELOPER_ERROR' ||
      rawMsg.toUpperCase().includes('DEVELOPER_ERROR')
    ) {
      return 'DEVELOPER_ERROR (10): Check that your app SHA-1 and package com.homeui.launcher match Google Cloud Console Android OAuth credentials.';
    }
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return 'Google Play Services is unavailable or outdated on this device.';
    }
    if (error.code === statusCodes.IN_PROGRESS) {
      return 'Google Sign-In is already in progress.';
    }
    if (error.code === statusCodes.SIGN_IN_REQUIRED) {
      return 'Google Sign-In required. Please reconnect your Google account.';
    }
    if (rawMsg) {
      return `${error.code}: ${rawMsg}`;
    }
  }
  if (error instanceof Error && error.message) {
    if (error.message.toUpperCase().includes('DEVELOPER_ERROR')) {
      return 'DEVELOPER_ERROR (10): Check that your app SHA-1 and package com.homeui.launcher match Google Cloud Console Android OAuth credentials.';
    }
    return error.message;
  }
  return 'Google Sign-In failed. Please try again.';
}

export async function getStoredGoogleAccountEmail(): Promise<string | null> {
  ensureGoogleSignInConfigured();
  const current = GoogleSignin.getCurrentUser();
  if (current?.user.email) {
    return current.user.email;
  }
  const saved = await getPreference(PREF_GOOGLE_USER_EMAIL);
  return saved?.trim() || null;
}

export async function hasNativeGoogleSession(): Promise<boolean> {
  ensureGoogleSignInConfigured();
  if (GoogleSignin.getCurrentUser() || GoogleSignin.hasPreviousSignIn()) {
    return true;
  }
  const savedEmail = await getPreference(PREF_GOOGLE_USER_EMAIL);
  return Boolean(savedEmail?.trim());
}

export async function connectGoogleAccount(): Promise<{
  cancelled: boolean;
  email: string | null;
}> {
  ensureGoogleSignInConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();

  if (!isSuccessResponse(response)) {
    return { cancelled: true, email: null };
  }

  let userData = response.data;
  const grantedScopes = userData.scopes ?? [];
  if (!grantedScopes.includes(GOOGLE_TASKS_SCOPE)) {
    const scopeRes = await GoogleSignin.addScopes({
      scopes: [GOOGLE_TASKS_SCOPE],
    });
    if (!scopeRes || !isSuccessResponse(scopeRes)) {
      throw new Error('Google Tasks permission was not granted.');
    }
    userData = scopeRes.data;
  }

  const tokens = await GoogleSignin.getTokens();
  lastAccessToken = tokens.accessToken;

  const email = userData.user.email;
  await setPreference(PREF_GOOGLE_USER_EMAIL, email);
  return { cancelled: false, email };
}

export async function disconnectGoogleAccount(): Promise<void> {
  ensureGoogleSignInConfigured();
  lastAccessToken = null;
  try {
    await GoogleSignin.revokeAccess();
  } catch {
    // Ignore revoke errors if token already invalidated
  }
  try {
    await GoogleSignin.signOut();
  } catch {
    // Ignore sign-out errors
  }
  await Promise.all([
    setPreference(PREF_GOOGLE_USER_EMAIL, ''),
    setPreference(PREF_GOOGLE_TASKS_CACHE, ''),
  ]);
}

async function getValidAccessToken(forceRefresh = false): Promise<string | null> {
  ensureGoogleSignInConfigured();

  let currentUser = GoogleSignin.getCurrentUser();
  if (!currentUser) {
    try {
      const silentRes = await GoogleSignin.signInSilently();
      if (silentRes.type === 'success') {
        currentUser = silentRes.data;
        if (silentRes.data.user.email) {
          void setPreference(PREF_GOOGLE_USER_EMAIL, silentRes.data.user.email);
        }
      }
    } catch {
      return null;
    }
  }

  if (!currentUser) {
    return null;
  }

  if (forceRefresh && lastAccessToken) {
    try {
      await GoogleSignin.clearCachedAccessToken(lastAccessToken);
    } catch {
      // Ignore cache clear error and still request fresh token
    }
  }

  try {
    const tokens = await GoogleSignin.getTokens();
    lastAccessToken = tokens.accessToken;
    return tokens.accessToken;
  } catch {
    // Retry silent sign-in once if Play Services token cache needs refresh
    try {
      const silentRes = await GoogleSignin.signInSilently();
      if (silentRes.type !== 'success') return null;
      const tokens = await GoogleSignin.getTokens();
      lastAccessToken = tokens.accessToken;
      return tokens.accessToken;
    } catch {
      return null;
    }
  }
}

async function googleTasksFetch(
  url: string,
  init?: RequestInit
): Promise<Response> {
  let token = await getValidAccessToken(false);
  if (!token) {
    throw new Error('NOT_AUTHENTICATED');
  }

  const doFetch = (bearer: string) =>
    fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });

  let response = await doFetch(token);
  if (response.status === 401) {
    token = await getValidAccessToken(true);
    if (!token) {
      throw new Error('NOT_AUTHENTICATED');
    }
    response = await doFetch(token);
    if (response.status === 401) {
      throw new Error('NOT_AUTHENTICATED');
    }
  }
  return response;
}

export async function getCachedTodayGoogleTasks(): Promise<GoogleTaskItem[]> {
  try {
    const raw = await getPreference(PREF_GOOGLE_TASKS_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<CachedTasksPayload>;
    if (
      parsed.dateKey !== getLocalDateKey() ||
      !Array.isArray(parsed.tasks)
    ) {
      return [];
    }
    return parsed.tasks;
  } catch {
    return [];
  }
}

export async function cacheTodayGoogleTasks(
  tasks: GoogleTaskItem[]
): Promise<void> {
  const payload: CachedTasksPayload = {
    dateKey: getLocalDateKey(),
    tasks,
  };
  await setPreference(PREF_GOOGLE_TASKS_CACHE, JSON.stringify(payload));
}

export async function fetchTodayGoogleTasks(): Promise<GoogleTaskItem[]> {
  const listsRes = await googleTasksFetch(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20'
  );
  if (!listsRes.ok) {
    throw new Error(`TASKS_LISTS_HTTP_${listsRes.status}`);
  }
  const listsJson = (await listsRes.json()) as {
    items?: GoogleTaskListApi[];
  };
  const lists = listsJson.items ?? [];
  if (lists.length === 0) {
    await cacheTodayGoogleTasks([]);
    return [];
  }

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const dueMinDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
    0,
    0,
    0,
    0
  );
  const dueMaxDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    23,
    59,
    59,
    999
  );
  const queryParams = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'true',
    maxResults: '50',
    dueMin: dueMinDate.toISOString(),
    dueMax: dueMaxDate.toISOString(),
  }).toString();

  const perListResults = await Promise.all(
    lists.map(async (list): Promise<GoogleTaskItem[]> => {
      const res = await googleTasksFetch(
        `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks?${queryParams}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: GoogleTaskApi[] };
      const items = data.items ?? [];
      const matched: GoogleTaskItem[] = [];
      for (const item of items) {
        if (item.deleted || !item.due) continue;
        // Google Tasks stores due dates as YYYY-MM-DDT00:00:00.000Z representing calendar date
        const dueDateKey = item.due.slice(0, 10);
        if (dueDateKey !== todayKey) continue;
        const title = item.title?.trim();
        if (!title) continue;
        matched.push({
          id: item.id,
          taskListId: list.id,
          taskListTitle: list.title?.trim() || 'Tasks',
          title,
          completed: item.status === 'completed',
          due: item.due,
          position: item.position ?? '',
        });
      }
      return matched;
    })
  );

  const flat = perListResults.flat().sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    return a.position.localeCompare(b.position);
  });

  await cacheTodayGoogleTasks(flat);
  return flat;
}

export const fetchTodayTasks = fetchTodayGoogleTasks;

export async function toggleTaskComplete(
  taskListId: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`;
  const res = await googleTasksFetch(url, {
    method: 'PATCH',
    body: JSON.stringify({
      status: completed ? 'completed' : 'needsAction',
      completed: completed ? new Date().toISOString() : null,
    }),
  });
  if (!res.ok) {
    throw new Error(`TASK_PATCH_HTTP_${res.status}`);
  }
}
