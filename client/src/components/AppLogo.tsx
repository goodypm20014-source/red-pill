import { Pill } from "lucide-react";

export default function AppLogo() {
  return (
    <div className="flex flex-col items-center gap-2">
      <div 
        className="w-16 h-16 rounded-full bg-primary flex items-center justify-center shadow-lg"
        data-testid="logo-pill"
      >
        <Pill className="w-8 h-8 text-primary-foreground" />
      </div>
      <span className="text-sm font-medium text-foreground">
        ХАПЧЕ
      </span>
      <span className="text-xs text-muted-foreground -mt-1">
        честно за добавките
      </span>
    </div>
  );
}
