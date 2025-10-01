import { useState, useRef } from "react";
import AppLogo from "@/components/AppLogo";
import CameraButton from "@/components/CameraButton";
import OfflineIndicator from "@/components/OfflineIndicator";
import ConfirmationModal from "@/components/ConfirmationModal";
import AnalysisModal from "@/components/AnalysisModal";
import ManualInputModal from "@/components/ManualInputModal";
import { scanImage, analyzeProduct, searchOnline } from "@/lib/ocr";
import { uploadProductImage } from "@/lib/imageCompression";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

type ScanState = "idle" | "scanning" | "processing" | "recognized" | "searching" | "manual_input" | "confirm" | "analysis";

interface ScanResult {
  productName: string;
  composition: string;
  confidence: number;
  productId?: string;
  analysis?: any;
  imageUrl?: string;
  matchScore?: number;
}

export default function Home() {
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanMode, setScanMode] = useState<"name" | "composition">("name");
  const [isOffline] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [recognizedName, setRecognizedName] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrTextForUpload, setOcrTextForUpload] = useState<string>("");
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setScanState("processing");
      setRecognizedName("");
      setSelectedFile(file);
      
      // Perform OCR
      const ocrText = await scanImage(file);
      setOcrTextForUpload(ocrText);
      
      if (!ocrText || ocrText.trim().length === 0) {
        // OCR failed completely - show modal with manual input option
        setScanResult({
          productName: "Не е разпознат",
          composition: "",
          confidence: 0,
          productId: undefined,
        });
        setScanState("confirm");
        return;
      }

      // Analyze the text and find matching product
      const result = await analyzeProduct(ocrText);
      
      // Show recognized name from server
      const extractedName = result.recognizedName || ocrText.split('\n')[0]?.trim() || ocrText.substring(0, 50);
      setRecognizedName(extractedName);
      setScanState("recognized");
      
      // Wait a moment to show the recognized name
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      if (!result.found) {
        // Product not found - check if this is first scan (name) or second scan (composition)
        if (scanMode === "name") {
          // First scan failed - ask if user wants to scan composition
          setScanResult({
            productName: extractedName,
            composition: "",
            confidence: 0,
            productId: undefined,
          });
          setScanState("confirm");
          return;
        } else {
          // Second scan (composition) also failed - ask for manual input
          setScanState("manual_input");
          return;
        }
      }

      // Upload image and calculate match score
      let imageUrl: string | undefined;
      let matchScore: number | undefined;
      
      try {
        const uploadResult = await uploadProductImage(
          result.product.id,
          file,
          ocrText
        );
        imageUrl = uploadResult.imageUrl;
        matchScore = uploadResult.matchScore;
        
        // Show match quality feedback
        if (!uploadResult.highConfidence) {
          toast({
            title: "Ниско качество на разпознаване",
            description: uploadResult.message,
            variant: "default",
          });
        }
      } catch (error) {
        console.error('Image upload failed:', error);
        // Continue without image - don't block the user
      }

      // Set scan result and show confirmation
      setScanResult({
        productName: result.product.name,
        composition: result.product.composition,
        confidence: 95,
        productId: result.product.id,
        analysis: result.analysis,
        imageUrl,
        matchScore,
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
      setRecognizedName("");
    } finally {
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCameraClick = () => {
    fileInputRef.current?.click();
  };

  const handleConfirm = () => {
    // Check if product was not found (confidence === 0)
    if (scanResult && scanResult.confidence === 0) {
      // User wants to scan composition for better identification
      setScanMode("composition");
      setScanState("idle");
      setScanResult(null);
      setRecognizedName("");
      toast({
        title: "Сканирайте състава",
        description: "Снимката на състава помага за по-точна идентификация на продукта.",
      });
    } else {
      // Product found and confirmed - show analysis
      setScanState("analysis");
    }
  };

  const handleCancel = () => {
    // Check if product was not found (confidence === 0)
    if (scanResult && scanResult.confidence === 0) {
      // User wants manual input instead of second scan
      setScanState("manual_input");
      // Clear scan result and recognized name for cleanliness
      setScanResult(null);
      setRecognizedName("");
    } else if (scanMode === "composition" && scanResult && scanResult.confidence > 0) {
      // Second scan (composition) found a product but user rejected it
      // Both scans failed to yield accepted match → go to manual input
      setScanState("manual_input");
      setScanResult(null);
      setRecognizedName("");
    } else {
      // Product found but user rejected during name phase - ask for composition scan
      if (scanMode === "name") {
        setScanMode("composition");
        toast({
          title: "Сканирайте състава",
          description: "Снимката на състава помага за по-точен онлайн анализ и намиране на информация за продукта.",
        });
      }
      setScanState("idle");
      setScanResult(null);
      setRecognizedName("");
    }
  };

  const handleManualSearch = async (manufacturer: string, productName: string) => {
    try {
      setScanState("searching");
      
      // Combine manufacturer and product name for search
      const searchQuery = [manufacturer, productName].filter(Boolean).join(' ');
      
      // Layer 1: Simple fuzzy search in database (NOT OCR analysis)
      const searchResponse = await fetch(`/api/products/search?q=${encodeURIComponent(searchQuery)}`);
      const products = await searchResponse.json();
      
      if (products && products.length > 0) {
        // Found in database! Use first result
        const product = products[0];
        
        setScanResult({
          productName: product.name,
          composition: product.composition,
          confidence: 95,
          productId: product.id,
          analysis: null, // Will be loaded in analysis page
        });
        
        setScanState("confirm");
        return;
      }
      
      // Layer 2: Search in external APIs (Open Food Facts, etc.)
      console.log("🌐 Product not in database, searching external APIs...");
      
      const onlineResult = await searchOnline(searchQuery);
      
      if (!onlineResult.found) {
        toast({
          title: "Продуктът не е намерен",
          description: "Не успяхме да намерим този продукт нито в нашата база данни, нито в онлайн източници.",
          variant: "destructive",
        });
        setScanState("idle");
        setRecognizedName("");
        return;
      }
      
      // Found online! Show toast
      toast({
        title: "✅ Намерен онлайн!",
          description: `${onlineResult.product.name} - добавен в базата данни`,
        });
        
        // Set scan result and show confirmation
        setScanResult({
          productName: onlineResult.product.name,
          composition: onlineResult.product.composition,
          confidence: 85, // Slightly lower confidence for online results
          productId: onlineResult.product.id,
          analysis: onlineResult.analysis,
        });
        
        setScanState("confirm");
    } catch (error) {
      console.error("Manual search error:", error);
      toast({
        title: "Грешка",
        description: "Възникна проблем при търсенето. Моля опитайте отново.",
        variant: "destructive",
      });
      setScanState("idle");
    }
  };

  const handleManualCancel = () => {
    setScanState("idle");
    setScanResult(null);
    setRecognizedName("");
    // Reset to name mode to start fresh
    setScanMode("name");
  };

  const handleAnalysisClose = () => {
    setScanState("idle");
    setScanMode("name");
    setScanResult(null);
    setRecognizedName("");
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
          <div className="text-center mb-6" data-testid="status-processing">
            <div className="text-lg font-medium text-foreground mb-2">
              Обработваме изображението...
            </div>
            <div className="text-sm text-muted-foreground">
              Разпознаваме текст и търсим продукта
            </div>
          </div>
        )}
        
        {scanState === "recognized" && recognizedName && (
          <div className="text-center mb-6 animate-in fade-in duration-500" data-testid="status-recognized">
            <div className="text-sm text-muted-foreground mb-2">
              Разпознато име:
            </div>
            <div className="text-xl font-semibold text-primary mb-3" data-testid="text-recognized-name">
              {recognizedName}
            </div>
            <div className="text-sm text-muted-foreground">
              Търся в базата данни...
            </div>
          </div>
        )}
        
        {scanState === "searching" && (
          <div className="text-center mb-6 animate-in fade-in duration-500" data-testid="status-searching">
            <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
            <div className="text-lg font-medium text-foreground mb-2">
              Търся в интернет...
            </div>
            <div className="text-sm text-muted-foreground">
              Проверяваме онлайн бази данни
            </div>
          </div>
        )}
        
        {/* Hidden file input for camera/upload */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelect}
          className="hidden"
          data-testid="input-camera-file"
        />
        
        <CameraButton
          mode={scanMode}
          loading={scanState === "scanning" || scanState === "processing"}
          disabled={scanState === "processing" || scanState === "recognized"}
          onClick={handleCameraClick}
          data-testid="button-camera"
        />
        
        {scanState === "idle" && (
          <div className="text-center text-sm text-muted-foreground max-w-sm">
            {scanMode === "name" ? (
              <>
                Снимайте името на продукта, а след това и състава.
                <br />
                Това помага за по-точен анализ онлайн.
              </>
            ) : (
              "Сканирайте таблицата със съставките за по-точна идентификация"
            )}
          </div>
        )}
      </main>

      <ManualInputModal
        open={scanState === "manual_input"}
        onSearch={handleManualSearch}
        onCancel={handleManualCancel}
      />

      {scanResult && (
        <>
          <ConfirmationModal
            open={scanState === "confirm"}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
            productName={scanResult.productName}
            composition={scanResult.composition}
            confidence={scanResult.confidence}
            imageUrl={scanResult.imageUrl}
            matchScore={scanResult.matchScore}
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
