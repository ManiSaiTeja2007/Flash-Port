// api.ts - Encapsulates all backend HTTP communications
//
// BASE URL DETECTION:
//   - When Go serves the built frontend at :8080 → same-origin → baseURL = ''
//   - When Vite dev/preview runs at :5173/:4173  → Vite proxy forwards /api/* to :8080
//     so baseURL still = '' (proxy handles it transparently)
//   - When phone accesses the app via Go at :8080 → same-origin → baseURL = ''
//
// The explicit absolute fallback is only needed if Go is not running and
// Vite proxy is also not available (rare edge case).

function resolveBaseURL(): string {
  if (typeof window === 'undefined') return '';
  const { port } = window.location;
  const p = parseInt(port, 10);
  // If the page is being served from a known Vite port AND no proxy is set up,
  // talk directly to Go on 8080. Otherwise same-origin (empty string) is correct.
  // In practice the Vite proxy handles this, but the fallback ensures phone
  // compatibility if someone opens a cached page from a different port.
  if (p === 4173 || p === 5173) {
    // Vite preview/dev — proxy forwards /api, so same-origin is fine.
    return '';
  }
  return '';
}

const BASE = resolveBaseURL();

export interface Device {
  ip: string;
  name: string;
  status: 'online' | 'offline';
  self: boolean;
}

export interface NetworkInfo {
  localIP: string;
  publicIP: string;
  interfaceCount: number;
}

export interface TransferProgress {
  progress: number;
  speed: number;
  rtt_ms?: number;
  loss_rate?: number;
  pacing_rate?: number;
  encrypted?: boolean;
}

export interface ServerFile {
  name: string;
  size: number;
  is_dir?: boolean;
}

export const api = {
  async getNetworkInfo(): Promise<NetworkInfo> {
    const response = await fetch(`${BASE}/api/network/info`);
    if (!response.ok) throw new Error('Failed to get network info');
    return response.json();
  },

  async scanNetwork(): Promise<Device[]> {
    const response = await fetch(`${BASE}/api/network/scan`);
    if (!response.ok) throw new Error('Failed to scan network');
    return response.json();
  },

  async listFiles(): Promise<ServerFile[]> {
    const response = await fetch(`${BASE}/api/files`);
    if (!response.ok) throw new Error('Failed to list server files');
    return response.json();
  },

  getDownloadUrl(filename: string): string {
    return `${BASE}/api/download?file=${encodeURIComponent(filename)}`;
  },

  async startTransfer(
    targetIP: string,
    payload: { file: File | null; files: FileList | null; isFolder: boolean }
  ): Promise<{ success: boolean; sessionId: string }> {
    const formData = new FormData();
    formData.append('targetIP', targetIP);
    formData.append('isFolder', payload.isFolder ? 'true' : 'false');

    if (payload.isFolder && payload.files) {
      for (let i = 0; i < payload.files.length; i++) {
        const file = payload.files[i];
        formData.append('files', file, file.webkitRelativePath);
      }
    } else if (payload.file) {
      formData.append('file', payload.file);
    } else {
      throw new Error('No files provided for transfer');
    }

    const response = await fetch(`${BASE}/api/transfer/start`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(errText || 'Failed to start transfer');
    }

    return response.json();
  },

  async getProgress(sessionId: string): Promise<TransferProgress> {
    const response = await fetch(`${BASE}/api/transfer/progress?session=${sessionId}`);
    if (!response.ok) throw new Error('Failed to get progress');
    return response.json();
  },

  uploadDirect(
    file: File,
    onProgress: (percent: number, speed: number) => void
  ): Promise<{ success: boolean; filename: string }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const startTime = Date.now();

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = (event.loaded / event.total) * 100;
          const elapsedSec = (Date.now() - startTime) / 1000;
          const speedMbps = elapsedSec > 0 ? (event.loaded * 8) / (elapsedSec * 1024 * 1024) : 0;
          onProgress(percent, speedMbps);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch (e) {
            reject(new Error('Invalid server response'));
          }
        } else {
          reject(new Error(xhr.statusText || 'Upload failed'));
        }
      };

      xhr.onerror = () => reject(new Error('Network upload error'));

      const formData = new FormData();
      formData.append('file', file);
      xhr.open('POST', `${BASE}/api/upload`);
      xhr.send(formData);
    });
  },

  async getPendingAuth(): Promise<{ id: string; filename: string; filesize: number; sender_ip: string; is_folder: boolean }[]> {
    const response = await fetch(`${BASE}/api/transfer/pending-auth`);
    if (!response.ok) throw new Error('Failed to get pending authorizations');
    return response.json();
  },

  async respondAuth(id: string, action: 'accept' | 'decline'): Promise<{ success: boolean }> {
    const response = await fetch(`${BASE}/api/transfer/respond-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    if (!response.ok) throw new Error('Failed to send authorization response');
    return response.json();
  },

  async listTransfers(): Promise<{
    id: string;
    filename: string;
    filesize: number;
    progress: number;
    speed: number;
    is_sender: boolean;
    peer_ip: string;
    rtt_ms: number;
    loss_rate: number;
    pacing_rate: number;
    encrypted: boolean;
    is_folder: boolean;
  }[]> {
    const response = await fetch(`${BASE}/api/transfer/list`);
    if (!response.ok) throw new Error('Failed to list active transfers');
    return response.json();
  },
};
