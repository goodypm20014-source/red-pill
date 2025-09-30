import OfflineIndicator from '../OfflineIndicator';

export default function OfflineIndicatorExample() {
  return (
    <div className="flex flex-col gap-4">
      <OfflineIndicator isOffline={true} />
      <OfflineIndicator isOffline={false} />
    </div>
  );
}
