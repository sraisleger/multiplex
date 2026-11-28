export interface DriveAudioFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
}

const blobCache = new Map<string, string>();
const loadingCache = new Map<string, Promise<string>>();

/**
 * Search Google Drive for audio files
 */
export async function listDriveAudioFiles(
  token: string,
  searchQuery = '',
  pageSize = 50
): Promise<{ files: DriveAudioFile[]; nextPageToken?: string }> {
  const audioConditions = [
    "mimeType contains 'audio/'",
    "name contains '.mp3'",
    "name contains '.wav'",
    "name contains '.m4a'",
    "name contains '.flac'",
    "name contains '.ogg'",
    "name contains '.aac'",
  ].join(' or ');

  let q = `trashed = false and (${audioConditions})`;
  if (searchQuery.trim()) {
    const sanitized = searchQuery.trim().replace(/'/g, "\\'");
    q += ` and name contains '${sanitized}'`;
  }

  const params = new URLSearchParams({
    q,
    fields: 'nextPageToken, files(id, name, mimeType, size, modifiedTime, webViewLink, thumbnailLink)',
    pageSize: pageSize.toString(),
    orderBy: 'modifiedTime desc',
  });

  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google Drive API error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  return {
    files: data.files || [],
    nextPageToken: data.nextPageToken,
  };
}

/**
 * Fetches an audio file from Google Drive as a media stream and returns an object URL
 */
export async function getDriveAudioBlobUrl(token: string, fileId: string): Promise<string> {
  // Check existing cached blob URL
  if (blobCache.has(fileId)) {
    return blobCache.get(fileId)!;
  }

  // Check ongoing download promise
  if (loadingCache.has(fileId)) {
    return loadingCache.get(fileId)!;
  }

  const downloadPromise = (async () => {
    try {
      const response = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Failed to download audio file (${response.status}): ${response.statusText}`);
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      blobCache.set(fileId, blobUrl);
      return blobUrl;
    } finally {
      loadingCache.delete(fileId);
    }
  })();

  loadingCache.set(fileId, downloadPromise);
  return downloadPromise;
}

/**
 * Format raw byte size to readable string (e.g. 4.2 MB)
 */
export function formatFileSize(bytes?: string | number): string {
  if (!bytes) return 'Unknown size';
  const num = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
  if (isNaN(num)) return 'Unknown size';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}
