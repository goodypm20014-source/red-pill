interface OfflineIndicatorProps {
  isOffline: boolean;
}

export default function OfflineIndicator({ isOffline }: OfflineIndicatorProps) {
  return (
    <div 
      className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-card border border-card-border"
      data-testid="indicator-offline"
    >
      <div 
        className={`w-2 h-2 rounded-full ${isOffline ? 'bg-chart-2' : 'bg-muted'}`}
      />
      <span className="text-xs font-medium text-foreground">
        {isOffline ? 'Офлайн' : 'Онлайн'}
      </span>
    </div>
  );
}
