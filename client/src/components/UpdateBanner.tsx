import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

interface VersionInfo {
  version: string;
  buildTime: string;
}

export default function UpdateBanner() {
  const [showBanner, setShowBanner] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [serverVersion, setServerVersion] = useState<string | null>(null);

  const checkVersion = async () => {
    if (isChecking) return;
    
    try {
      setIsChecking(true);
      const response = await fetch('/api/version', {
        cache: 'no-store',
      });
      
      if (!response.ok) {
        console.warn('Version check failed:', response.status);
        return;
      }
      
      const versionInfo: VersionInfo = await response.json();
      setServerVersion(versionInfo.version);
      
      const storedVersion = localStorage.getItem('app_version');
      
      if (!storedVersion) {
        localStorage.setItem('app_version', versionInfo.version);
        return;
      }
      
      if (storedVersion !== versionInfo.version) {
        console.log(`Version mismatch: stored=${storedVersion}, server=${versionInfo.version}`);
        
        // Auto-update version in localStorage (no banner for minor updates)
        localStorage.setItem('app_version', versionInfo.version);
        
        // Only show banner for major version changes (e.g., 1.x → 2.x)
        const storedMajor = parseInt(storedVersion.split('.')[0]);
        const serverMajor = parseInt(versionInfo.version.split('.')[0]);
        
        if (storedMajor !== serverMajor) {
          setShowBanner(true);
        }
      } else {
        localStorage.setItem('app_version', versionInfo.version);
      }
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('Version check error:', error);
      }
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    checkVersion();

    const interval = setInterval(checkVersion, 15 * 60 * 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkVersion();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleUpdate = () => {
    if (serverVersion) {
      localStorage.setItem('app_version', serverVersion);
    }
    window.location.reload();
  };

  if (!showBanner) return null;

  return (
    <div 
      className="fixed bottom-0 left-0 right-0 z-50 bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-lg"
      data-testid="banner-update"
    >
      <div className="max-w-screen-sm mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <p className="text-sm font-medium">
            Налична е нова версия на приложението
          </p>
        </div>
        <Button
          onClick={handleUpdate}
          variant="secondary"
          size="sm"
          className="flex-shrink-0"
          data-testid="button-reload"
        >
          Обнови
        </Button>
      </div>
    </div>
  );
}
