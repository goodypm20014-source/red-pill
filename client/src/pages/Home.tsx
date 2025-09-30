import { useState } from "react";
import AppLogo from "@/components/AppLogo";
import CameraButton from "@/components/CameraButton";
import OfflineIndicator from "@/components/OfflineIndicator";
import ConfirmationModal from "@/components/ConfirmationModal";
import AnalysisModal from "@/components/AnalysisModal";
import { captureFromCamera, scanImage, analyzeProduct } from "@/lib/ocr";
import { useToast } from "@/hooks/use-toast";

type ScanState = "idle" | "scanning" | "processing" | "confirm" | "analysis";

interface ScanResult {
  productName: string;
  composition: string;
  confidence: number;
  productId?: string;
  analysis?: any;
}

export default function Home() {
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanMode, setScanMode] = useState<"name" | "composition">("name");
  const [isOffline] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const { toast } = useToast();

  const handleCameraClick = async () => {
    try {
      setScanState("scanning");
      
      // Capture image from camera
      const imageFile = await captureFromCamera();
      
      setScanState("processing");
      
      // Perform OCR
      const ocrText = await scanImage(imageFile);
      
      if (!ocrText || ocrText.trim().length === 0) {
        toast({
          title: "Грешка при сканиране",
          description: "Не успяхме да разпознаем текст от изображението. Моля опитайте отново.",
          variant: "destructive",
        });
        setScanState("idle");
        return;
      }

      // Analyze the text and find matching product
      const result = await analyzeProduct(ocrText);
      
      if (!result.found) {
        toast({
          title: "Продуктът не е намерен",
          description: result.message || "Не успяхме да намерим този продукт в нашата база данни.",
          variant: "destructive",
        });
        setScanState("idle");
        return;
      }

      // Set scan result and show confirmation
      setScanResult({
        productName: result.product.name,
        composition: result.product.composition,
        confidence: 95,
        productId: result.product.id,
        analysis: result.analysis,
      });
      
      setScanState("confirm");
      
    } catch (error) {
      console.error("Scan error:", error);
      toast({
        title: "Грешка",
        description: "Възникна проблем при сканирането. Моля опитайте отново.",
        variant: "destructive",
      });
      setScanState("idle");
    }
  };

  const handleConfirm = () => {
    setScanState("analysis");
  };

  const handleCancel = () => {
    if (scanMode === "name") {
      setScanMode("composition");
      toast({
        title: "Сканирайте отново",
        description: "Сега сканирайте състава на продукта за по-точни резултати.",
      });
    }
    setScanState("idle");
    setScanResult(null);
  };

  const handleAnalysisClose = () => {
    setScanState("idle");
    setScanMode("name");
    setScanResult(null);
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

      <main className="flex-1 flex flex-col items-center justify-center px-6 gap-4">
        {scanState === "processing" && (
          <div className="text-center mb-6">
            <div className="text-lg font-medium text-foreground mb-2">
              Обработваме изображението...
            </div>
            <div className="text-sm text-muted-foreground">
              Разпознаваме текст и търсим продукта
            </div>
          </div>
        )}
        
        <CameraButton
          mode={scanMode}
          loading={scanState === "scanning" || scanState === "processing"}
          onClick={handleCameraClick}
          data-testid="button-camera"
        />
        
        {scanMode === "composition" && (
          <div className="text-center text-sm text-muted-foreground max-w-sm">
            Сканирайте таблицата със съставките за по-точна идентификация
          </div>
        )}
      </main>

      {scanResult && (
        <>
          <ConfirmationModal
            open={scanState === "confirm"}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
            productName={scanResult.productName}
            composition={scanResult.composition}
            confidence={scanResult.confidence}
          />

          <AnalysisModal
            open={scanState === "analysis"}
            onClose={handleAnalysisClose}
            productName={scanResult.productName}
            overallRating={scanResult.analysis?.overallRating || 0}
            productId={scanResult.productId}
          />
        </>
      )}
    </div>
  );
}
