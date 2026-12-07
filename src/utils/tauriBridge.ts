import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export interface McpStatusInfo {
  running: boolean;
  port: number;
  endpoint: string;
}

export interface LiveLinkStatusInfo {
  running: boolean;
  port: number;
  endpoint: string;
  clientCount: number;
  lastBroadcastMs: number;
  broadcastCount: number;
}

export interface WorkspaceBackupInfo {
  path: string;
  fileName: string;
  sizeBytes: number;
  modifiedMs: number;
}

export interface WorkspaceOpenResult {
  folderPath: string;
  projectFilePath: string;
  projectJson: string;
  backups: WorkspaceBackupInfo[];
}

export interface WorkspaceSaveResult {
  folderPath: string;
  projectFilePath: string;
  prefabFilePath: string | null;
  backupFilePath: string | null;
  backups: WorkspaceBackupInfo[];
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function pickSaveFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<string | null>('pick_save_folder');
}

export async function pickOpenProjectFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<string | null>('pick_open_project_file');
}

export async function pickSaveProjectFile(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<string | null>('pick_save_project_file', { defaultName });
}

export async function saveWorkspaceFolder(opts: {
  folderPath: string;
  projectJson: string;
  prefabJson?: string | null;
  createBackup: boolean;
  maxBackups: number;
}): Promise<WorkspaceSaveResult> {
  if (!isTauriRuntime()) {
    throw new Error('Workspace folder save requires Tauri desktop runtime');
  }
  return await invoke<WorkspaceSaveResult>('save_workspace_folder', {
    folderPath: opts.folderPath,
    projectJson: opts.projectJson,
    prefabJson: opts.prefabJson ?? null,
    createBackup: opts.createBackup,
    maxBackups: opts.maxBackups,
  });
}

export async function openWorkspaceFolder(folderPath: string): Promise<WorkspaceOpenResult> {
  if (!isTauriRuntime()) {
    throw new Error('Workspace folder open requires Tauri desktop runtime');
  }
  return await invoke<WorkspaceOpenResult>('open_workspace_folder', { folderPath });
}

export async function listWorkspaceBackups(folderPath: string): Promise<WorkspaceBackupInfo[]> {
  if (!isTauriRuntime() || !folderPath) return [];
  return await invoke<WorkspaceBackupInfo[]>('list_workspace_backups', { folderPath });
}

export async function writeTextToDisk(fullPath: string, contents: string): Promise<string> {
  return await invoke<string>('write_text_asset', { path: fullPath, contents });
}

export async function writeBinaryToDisk(fullPath: string, bytes: Uint8Array): Promise<string> {
  return await invoke<string>('write_binary_asset', {
    path: fullPath,
    bytes: Array.from(bytes),
  });
}

export async function readTextFromDisk(fullPath: string): Promise<string> {
  return await invoke<string>('read_text_asset', { path: fullPath });
}

export async function listFilesInDir(dir: string, extension?: string): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return await invoke<string[]>('list_directory_files', { dir, extension: extension ?? null });
}

export async function getMcpStatus(): Promise<McpStatusInfo> {
  if (!isTauriRuntime()) {
    return { running: false, port: 47821, endpoint: 'http://127.0.0.1:47821/mcp' };
  }
  return await invoke<McpStatusInfo>('get_mcp_status');
}

export async function startMcpServer(port: number): Promise<McpStatusInfo> {
  if (!isTauriRuntime()) {
    throw new Error('MCP server requires running LuBench in Tauri desktop mode (npm run tauri dev)');
  }
  return await invoke<McpStatusInfo>('start_mcp_server', { port });
}

export async function stopMcpServer(): Promise<McpStatusInfo> {
  if (!isTauriRuntime()) {
    return { running: false, port: 47821, endpoint: 'http://127.0.0.1:47821/mcp' };
  }
  return await invoke<McpStatusInfo>('stop_mcp_server');
}

export async function syncMcpSceneState(snapshot: unknown): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('sync_mcp_scene_state', { snapshot });
  } catch {
    // Ignore sync errors when Tauri window is closing
  }
}

export async function submitMcpCapture(requestId: number, dataUrl: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('submit_mcp_capture', { requestId, dataUrl });
}

export async function listenMcpCommands(
  handler: (payload: { tool: string; arguments: Record<string, unknown> }) => void
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  const win = window as unknown as Record<string, unknown>;
  if (typeof win.__lubench_mcp_unlisten === 'function') {
    (win.__lubench_mcp_unlisten as () => void)();
    win.__lubench_mcp_unlisten = null;
  }
  const unlisten = await listen<{ tool: string; arguments: Record<string, unknown> }>(
    'mcp-command',
    (event) => handler(event.payload)
  );
  win.__lubench_mcp_unlisten = unlisten;
  return unlisten;
}

// --- Live Link WebSocket Bridge ---

export async function getLiveLinkStatus(): Promise<LiveLinkStatusInfo> {
  if (!isTauriRuntime()) {
    return {
      running: false,
      port: 47822,
      endpoint: 'ws://127.0.0.1:47822',
      clientCount: 0,
      lastBroadcastMs: 0,
      broadcastCount: 0,
    };
  }
  return await invoke<LiveLinkStatusInfo>('get_livelink_status');
}

export async function startLiveLinkServer(port: number): Promise<LiveLinkStatusInfo> {
  if (!isTauriRuntime()) {
    throw new Error('Live Link WebSocket server requires Tauri desktop runtime (npm run tauri dev)');
  }
  return await invoke<LiveLinkStatusInfo>('start_livelink_server', { port });
}

export async function stopLiveLinkServer(): Promise<LiveLinkStatusInfo> {
  if (!isTauriRuntime()) {
    return {
      running: false,
      port: 47822,
      endpoint: 'ws://127.0.0.1:47822',
      clientCount: 0,
      lastBroadcastMs: 0,
      broadcastCount: 0,
    };
  }
  return await invoke<LiveLinkStatusInfo>('stop_livelink_server');
}

export async function broadcastLiveLinkUpdate(payload: unknown): Promise<number> {
  if (!isTauriRuntime()) return 0;
  try {
    return await invoke<number>('broadcast_livelink_update', {
      payloadJson: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
  } catch {
    return 0;
  }
}

export async function listenLiveLinkStatus(
  handler: (status: LiveLinkStatusInfo) => void
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return await listen<LiveLinkStatusInfo>('livelink-status', (event) => handler(event.payload));
}

export function joinPath(dir: string, filename: string): string {
  const cleanDir = dir.replace(/[\\/]+$/, '');
  const sep = cleanDir.includes('\\') ? '\\' : '/';
  return `${cleanDir}${sep}${filename}`;
}


export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  notes: string;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

export async function checkForUpdates(currentVersion = '1.0.0'): Promise<UpdateCheckResult> {
  const endpoint = 'https://api.github.com/repos/LuminaEngineOrg/LuBench/releases/latest';
  const res = await fetch(endpoint, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) {
    throw new Error(`No published release found yet (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { tag_name?: string; html_url?: string; body?: string };
  const latestVersion = (data.tag_name ?? currentVersion).replace(/^v/i, '');
  return {
    currentVersion,
    latestVersion,
    updateAvailable: compareSemver(latestVersion, currentVersion) > 0,
    releaseUrl: data.html_url ?? 'https://github.com/LuminaEngineOrg/LuBench/releases',
    notes: data.body ?? '',
  };
}
