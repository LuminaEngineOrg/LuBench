import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export interface McpStatusInfo {
  running: boolean;
  port: number;
  endpoint: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function pickSaveFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<string | null>('pick_save_folder');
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

export function joinPath(dir: string, filename: string): string {
  const cleanDir = dir.replace(/[\\/]+$/, '');
  const sep = cleanDir.includes('\\') ? '\\' : '/';
  return `${cleanDir}${sep}${filename}`;
}

