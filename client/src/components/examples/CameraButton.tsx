import { useState } from 'react';
import CameraButton from '../CameraButton';

export default function CameraButtonExample() {
  const [mode, setMode] = useState<"name" | "composition">("name");
  const [loading, setLoading] = useState(false);

  const handleClick = () => {
    console.log(`Camera button clicked - mode: ${mode}`);
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      if (mode === "name") {
        setMode("composition");
      }
    }, 2000);
  };

  return (
    <div className="flex flex-col gap-4 items-center">
      <CameraButton mode={mode} loading={loading} onClick={handleClick} />
      <button 
        onClick={() => setMode(mode === "name" ? "composition" : "name")}
        className="text-sm text-muted-foreground underline"
      >
        Toggle mode (demo)
      </button>
    </div>
  );
}
