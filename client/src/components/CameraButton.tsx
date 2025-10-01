import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CameraButtonProps {
  mode: "name" | "composition";
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export default function CameraButton({ mode, loading = false, disabled = false, onClick }: CameraButtonProps) {
  const isNameMode = mode === "name";
  
  return (
    <div className="flex flex-col items-center gap-6">
      <Button
        size="icon"
        onClick={onClick}
        disabled={loading || disabled}
        className={`w-48 h-48 rounded-full shadow-xl hover-elevate active-elevate-2 transition-all ${
          isNameMode 
            ? "bg-primary hover:bg-primary" 
            : "bg-chart-3 hover:bg-chart-3"
        }`}
        data-testid={isNameMode ? "button-scan-name" : "button-scan-composition"}
      >
        {loading ? (
          <Loader2 className="w-12 h-12 text-white animate-spin" />
        ) : (
          <Camera className="w-12 h-12 text-white" />
        )}
      </Button>
      <span className="text-lg font-semibold text-foreground text-center">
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
