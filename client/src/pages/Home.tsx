import { useState } from "react";
import AppLogo from "@/components/AppLogo";
import CameraButton from "@/components/CameraButton";
import OfflineIndicator from "@/components/OfflineIndicator";
import ConfirmationModal from "@/components/ConfirmationModal";
import AnalysisModal from "@/components/AnalysisModal";

type ScanState = "idle" | "scanning" | "confirm" | "analysis";

export default function Home() {
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanMode, setScanMode] = useState<"name" | "composition">("name");
  const [isOffline] = useState(true);

  const handleCameraClick = () => {
    console.log("Camera clicked, mode:", scanMode);
    setScanState("scanning");
    
    setTimeout(() => {
      setScanState("confirm");
    }, 2000);
  };

  const handleConfirm = () => {
    console.log("Product confirmed");
    setScanState("analysis");
  };

  const handleCancel = () => {
    console.log("Product rejected");
    if (scanMode === "name") {
      setScanMode("composition");
    }
    setScanState("idle");
  };

  const handleAnalysisClose = () => {
    setScanState("idle");
    setScanMode("name");
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex items-center justify-between p-6 pt-safe">
        <div className="flex-1" />
        <AppLogo />
        <div className="flex-1 flex justify-end">
          <OfflineIndicator isOffline={isOffline} />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6">
        <CameraButton
          mode={scanMode}
          loading={scanState === "scanning"}
          onClick={handleCameraClick}
        />
      </main>

      <ConfirmationModal
        open={scanState === "confirm"}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        productName="Liquid Collagen Pure Nutrition"
        composition="Хидролизиран колаген (10 g), витамин C (80 mg), витамин K (75 mcg), селен (55 mcg)"
        confidence={95}
      />

      <AnalysisModal
        open={scanState === "analysis"}
        onClose={handleAnalysisClose}
        productName="Liquid Collagen Pure Nutrition"
        overallRating={87}
      />
    </div>
  );
}
