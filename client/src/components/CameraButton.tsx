import { useState, useRef, useEffect } from "react";
import { Camera, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CameraButtonProps {
  mode: "name" | "composition";
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onLongPress: () => void;
}

const LONG_PRESS_DURATION = 2000; // 2 seconds

export default function CameraButton({ mode, loading = false, disabled = false, onClick, onLongPress }: CameraButtonProps) {
  const isNameMode = mode === "name";
  const [isPressing, setIsPressing] = useState(false); // Tracks if button is being held
  const [longPressProgress, setLongPressProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);
  
  const clearTimers = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  };

  const handlePressStart = (e: React.PointerEvent) => {
    if (loading || disabled) return;
    
    // Start long-press detection FIRST
    setIsPressing(true);
    setLongPressProgress(0);
    startTimeRef.current = Date.now();
    
    // Prevent text selection AFTER setting state
    e.preventDefault();
    
    // Capture pointer to ensure we get pointerup even if moved off element
    if (e.currentTarget instanceof Element) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointerIdRef.current = e.pointerId;
      } catch (err) {
        // Pointer capture might not be available in some contexts (e.g., tests)
        // Continue without capture - the important part is the preventDefault above
      }
    }
    
    // Update progress every 50ms
    progressIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const progress = Math.min((elapsed / LONG_PRESS_DURATION) * 100, 100);
      setLongPressProgress(progress);
    }, 50);
    
    // Trigger long press after 2 seconds
    timerRef.current = setTimeout(() => {
      setIsPressing(false);
      setLongPressProgress(0);
      clearTimers();
      onLongPress();
    }, LONG_PRESS_DURATION);
  };

  const handlePressEnd = () => {
    if (loading || disabled) return;
    
    const elapsed = Date.now() - startTimeRef.current;
    const wasPressing = isPressing;
    
    clearTimers();
    
    // If released before 2 seconds, treat as regular click
    if (elapsed < LONG_PRESS_DURATION && wasPressing) {
      onClick();
      setIsPressing(false);
      setLongPressProgress(0);
    } else if (!wasPressing) {
      // Not in pressing state, just reset
      setIsPressing(false);
      setLongPressProgress(0);
    }
    // If long press completed (elapsed >= LONG_PRESS_DURATION), 
    // the timeout already handled cleanup
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Reset long-press state if loading or disabled changes mid-press
  useEffect(() => {
    if ((loading || disabled) && isPressing) {
      clearTimers();
      setIsPressing(false);
      setLongPressProgress(0);
    }
  }, [loading, disabled, isPressing]);
  
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="relative">
        <Button
          size="icon"
          onPointerDown={handlePressStart}
          onPointerUp={handlePressEnd}
          onPointerCancel={handlePressEnd}
          disabled={loading || disabled}
          className={`w-48 h-48 rounded-full shadow-xl hover-elevate active-elevate-2 transition-all select-none touch-none ${
            isNameMode 
              ? "bg-primary hover:bg-primary" 
              : "bg-chart-3 hover:bg-chart-3"
          }`}
          data-testid={isNameMode ? "button-scan-name" : "button-scan-composition"}
        >
          {loading ? (
            <Loader2 className="w-12 h-12 text-white animate-spin" data-testid="icon-loading" />
          ) : (
            <Camera className="w-12 h-12 text-white" data-testid="icon-camera" />
          )}
        </Button>
        
        {/* Progress ring for long press */}
        {isPressing && longPressProgress < 100 && (
          <svg
            className="absolute top-0 left-0 w-48 h-48 -rotate-90"
            viewBox="0 0 192 192"
          >
            <circle
              cx="96"
              cy="96"
              r="92"
              stroke="white"
              strokeWidth="4"
              fill="none"
              opacity="0.3"
            />
            <circle
              cx="96"
              cy="96"
              r="92"
              stroke="white"
              strokeWidth="4"
              fill="none"
              strokeDasharray={`${2 * Math.PI * 92}`}
              strokeDashoffset={`${2 * Math.PI * 92 * (1 - longPressProgress / 100)}`}
              className="transition-all duration-50"
            />
          </svg>
        )}
      </div>
      
      <span 
        className="text-lg font-semibold text-foreground text-center select-none"
        data-testid="text-camera-label"
      >
        {loading 
          ? "Обработва се..." 
          : isNameMode 
            ? "Снимай името" 
            : "Снимай състава"
        }
      </span>
    </div>
  );
}
