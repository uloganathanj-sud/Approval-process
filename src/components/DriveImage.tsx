import { useEffect, useState } from 'react';
import { ExternalLink, FileImage } from 'lucide-react';
import { extractDriveFileId, fetchDriveMediaObjectUrl } from '../lib/googleDrive.ts';

interface DriveImageProps {
  src: string;
  alt: string;
  driveConnected: boolean;
  className?: string;
}

export function DriveImage({ src, alt, driveConnected, className = '' }: DriveImageProps) {
  const driveId = extractDriveFileId(src);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setLoadError(false);
    setObjectUrl(null);
    if (!driveId || !driveConnected) return;

    let active = true;
    let createdUrl: string | null = null;

    fetchDriveMediaObjectUrl(driveId)
      .then((url) => {
        if (active) {
          createdUrl = url;
          setObjectUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [driveId, driveConnected, src]);

  if (!driveId) {
    if (loadError) {
      return (
        <div className={`flex flex-col items-center justify-center bg-slate-100 text-slate-500 text-[11px] p-2 ${className}`}>
          <FileImage className="w-4 h-4 mb-1" aria-hidden="true" />
          <span>Image</span>
        </div>
      );
    }
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setLoadError(true)}
        className={className}
      />
    );
  }

  if (objectUrl && !loadError) {
    return (
      <img
        src={objectUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setLoadError(true)}
        className={className}
      />
    );
  }

  return (
    <div className={`flex flex-col items-center justify-center bg-slate-100 text-slate-600 text-[10px] p-2 text-center ${className}`}>
      <ExternalLink className="w-3.5 h-3.5 mb-1 text-blue-600" aria-hidden="true" />
      <span className="truncate max-w-full">
        {driveConnected ? 'Loading Drive...' : 'Drive Image'}
      </span>
    </div>
  );
}
