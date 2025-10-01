import { useState, useRef } from "react";
import AppLogo from "@/components/AppLogo";
import CameraButton from "@/components/CameraButton";
import OfflineIndicator from "@/components/OfflineIndicator";
import ConfirmationModal from "@/components/ConfirmationModal";
import AnalysisModal from "@/components/AnalysisModal";
import ManualInputModal from "@/components/ManualInputModal";
import DeepSearchModal from "@/components/DeepSearchModal";
import { scanImage, analyzeProduct, searchOnline, visionScanImage } from "@/lib/ocr";
import { uploadProductImage } from "@/lib/imageCompression";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

type ScanState = "idle" | "scanning" | "processing" | "recognized" | "searching" | "manual_input" | "deep_search_prompt" | "deep_searching" | "confirm" | "analysis";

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
      
      // HYBRID APPROACH: Tesseract first → Gemini fallback if needed
      const ocrText = await scanImage(file);
      
      // Check if OCR returned meaningful text (at least 5 characters)
      const hasValidOCR = ocrText && ocrText.trim().length >= 5;
      
      let result;
      let finalOcrText = ocrText;
      
      if (!hasValidOCR) {
        // OCR failed - check if we have a recent scan in cache
        console.log('📸 Offline OCR insufficient, checking cache...');
        
        // Get last scanned product from localStorage
        const lastScannedStr = localStorage.getItem('lastScannedProduct');
        if (lastScannedStr) {
          try {
            const lastScanned = JSON.parse(lastScannedStr);
            const timeSinceLastScan = Date.now() - (lastScanned.timestamp || 0);
            
            // If last scan was within 60 seconds, reuse it automatically
            if (timeSinceLastScan < 60000 && lastScanned.id) { // 60 seconds
              console.log(`🔄 Reusing recent scan: ${lastScanned.name}`);
              toast({
                title: "Кеширан продукт (офлайн)",
                description: `Използвам наскоро сканиран: ${lastScanned.name}`,
                variant: "default",
                duration: 3000,
              });
              
              // Fetch product details from database
              try {
                const productResponse = await fetch(`/api/products/${lastScanned.id}`);
                const product = await productResponse.json();
                
                const analysisResponse = await fetch(`/api/analysis/${lastScanned.id}`);
                const analysis = await analysisResponse.json();
                
                // Show recognized name
                setRecognizedName(product.name);
                setScanState("recognized");
                await new Promise(resolve => setTimeout(resolve, 1500));
                
                // Upload new image for this scan
                let imageUrl: string | undefined;
                let matchScore: number | undefined;
                try {
                  const uploadResult = await uploadProductImage(
                    product.id,
                    file,
                    product.name
                  );
                  imageUrl = uploadResult.imageUrl;
                  matchScore = uploadResult.matchScore;
                } catch (error) {
                  console.error('Image upload failed:', error);
                }
                
                setScanResult({
                  productName: product.name,
                  composition: product.composition,
                  confidence: 90,
                  productId: product.id,
                  analysis,
                  imageUrl,
                  matchScore,
                });
                setScanState("confirm");
                return;
              } catch (error) {
                console.error('Failed to fetch cached product:', error);
                // Continue to AI scan if fetch fails
              }
            }
          } catch (e) {
            console.error('Failed to parse cached product:', e);
          }
        }
        
        // Use Gemini Vision
        console.log('📸 Using AI Vision for recognition...');
        toast({
          title: "Използвам AI визия",
          description: "Офлайн разпознаването не успя, превключвам към AI...",
          variant: "default",
        });
        
        try {
          const visionResult = await visionScanImage(file);
          const recognizedProductName = visionResult.visionData?.name || "Не е разпознат";
          finalOcrText = recognizedProductName;
          setOcrTextForUpload(recognizedProductName);
          
          if (visionResult.found && visionResult.product) {
            // Product found via Vision AI!
            const extractedName = recognizedProductName;
            setRecognizedName(extractedName);
            setScanState("recognized");
            await new Promise(resolve => setTimeout(resolve, 1500));
            
            // Cache product in localStorage for quick reuse
            try {
              localStorage.setItem('lastScannedProduct', JSON.stringify({
                id: visionResult.product.id,
                name: visionResult.product.name,
                timestamp: Date.now()
              }));
            } catch (e) {
              console.error('Failed to cache product:', e);
            }
            
            // Use best image from database if available (AI Vision found it)
            let imageUrl: string | undefined;
            let matchScore: number | undefined;
            
            if (visionResult.bestImage) {
              // AI Vision found product with existing image - use that for display
              imageUrl = visionResult.bestImage.imageUrl;
              matchScore = visionResult.bestImage.matchScore;
              console.log('📸 Using best image from database:', imageUrl);
              
              // But also upload user's photo in background for potential quality upgrade
              uploadProductImage(
                visionResult.product.id,
                file,
                recognizedProductName
              ).then(() => {
                console.log('📤 Background uploaded user photo for potential upgrade');
              }).catch(error => {
                console.error('Background upload failed:', error);
              });
            } else {
              // No existing image - upload user's photo
              try {
                const uploadResult = await uploadProductImage(
                  visionResult.product.id,
                  file,
                  recognizedProductName
                );
                imageUrl = uploadResult.imageUrl;
                matchScore = uploadResult.matchScore;
                console.log('📤 Uploaded new product image');
              } catch (error) {
                console.error('Image upload failed:', error);
              }
            }

            setScanResult({
              productName: visionResult.product.name,
              composition: visionResult.product.composition,
              confidence: 95,
              productId: visionResult.product.id,
              analysis: visionResult.analysis,
              imageUrl,
              matchScore,
            });
            setScanState("confirm");
            return;
          } else {
            // Vision API recognized text but product not in database
            setScanResult({
              productName: recognizedProductName,
              composition: "",
              confidence: 0,
              productId: undefined,
            });
            setScanState("confirm");
            return;
          }
        } catch (visionError: any) {
          console.error('Vision AI also failed:', visionError);
          
          // Check if it's API overload (503)
          if (visionError.message?.includes('overloaded') || visionError.message?.includes('503')) {
            toast({
              title: "Доста хора има на опашката",
              description: "Трябва минутка. Моля опитайте отново след малко.",
              variant: "default",
            });
          }
          
          // Both OCR and Vision failed - show manual input
          setScanResult({
            productName: "Не е разпознат",
            composition: "",
            confidence: 0,
            productId: undefined,
          });
          setScanState("confirm");
          return;
        }
      }
      
      // OCR returned valid text - proceed with normal flow
      setOcrTextForUpload(finalOcrText);
      result = await analyzeProduct(finalOcrText);
      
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

  const handleLongPress = () => {
    // Open file picker for upload (without camera capture)
    if (fileInputRef.current) {
      // Temporarily remove capture attribute to allow gallery selection
      fileInputRef.current.removeAttribute('capture');
      fileInputRef.current.click();
      // Restore capture attribute after selection
      setTimeout(() => {
        if (fileInputRef.current) {
          fileInputRef.current.setAttribute('capture', 'environment');
        }
      }, 100);
    }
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
        // Layer 3: Offer deep search with AI Vision
        console.log("🔮 External APIs failed, prompting for deep search...");
        setScanState("deep_search_prompt");
        return;
      }
      
      // Found online! Show toast
      toast({
        title: "Намерен онлайн!",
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

  const handleDeepSearchConfirm = async () => {
    if (!selectedFile) {
      toast({
        title: "Липсва снимка",
        description: "Deep search изисква снимка. Моля снимайте продукта отново.",
        variant: "default",
      });
      setScanState("idle");
      setScanMode("name");
      return;
    }

    try {
      setScanState("deep_searching");

      // Create FormData to upload image
      const formData = new FormData();
      formData.append('image', selectedFile);

      console.log('🔮 Calling AI Vision API...');

      const response = await fetch('/api/vision-search', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Vision search failed');
      }

      if (!result.found) {
        toast({
          title: "Продуктът не е намерен",
          description: result.message || "AI визията не успя да идентифицира продукта",
          variant: "destructive",
        });
        setScanState("idle");
        return;
      }

      // Success! Show result
      toast({
        title: "Намерен с AI визия!",
        description: result.message,
      });

      // Use best image from database if available (AI Vision found it)
      let imageUrl: string | undefined;
      let matchScore: number | undefined;
      
      if (result.bestImage) {
        // AI Vision found product with existing image - use that for display
        imageUrl = result.bestImage.imageUrl;
        matchScore = result.bestImage.matchScore;
        console.log('📸 Using best image from database:', imageUrl);
        
        // But also upload user's photo in background for potential quality upgrade
        uploadProductImage(
          result.product.id,
          selectedFile,
          result.product.name
        ).then(() => {
          console.log('📤 Background uploaded user photo for potential upgrade');
        }).catch(error => {
          console.error('Background upload failed:', error);
        });
      } else {
        // No existing image - upload user's photo
        try {
          const uploadResult = await uploadProductImage(
            result.product.id,
            selectedFile,
            result.product.name
          );
          imageUrl = uploadResult.imageUrl;
          matchScore = uploadResult.matchScore;
          console.log('📤 Uploaded new product image');
        } catch (error) {
          console.error('Image upload failed:', error);
        }
      }

      setScanResult({
        productName: result.product.name,
        composition: result.product.composition,
        confidence: 90,
        productId: result.product.id,
        analysis: result.analysis,
        imageUrl,
        matchScore,
      });

      setScanState("confirm");

    } catch (error: any) {
      console.error("Vision search error:", error);
      
      // Check if it's API key missing
      if (error.message?.includes('API_KEY')) {
        toast({
          title: "Deep Search недостъпен",
          description: "AI визията не е конфигурирана. Моля опитайте ръчно търсене.",
          variant: "destructive",
        });
      } else if (error.message?.includes('overloaded') || error.message?.includes('503')) {
        // Google API is overloaded (503 error)
        toast({
          title: "Доста хора има на опашката",
          description: "Трябва минутка. Моля опитайте отново след малко.",
          variant: "default",
        });
      } else {
        toast({
          title: "Грешка",
          description: "Deep search не успя. Моля опитайте отново.",
          variant: "destructive",
        });
      }
      
      setScanState("idle");
    }
  };

  const handleDeepSearchCancel = () => {
    toast({
      title: "Deep search отказан",
      description: "Можете да опитате ръчно търсене или нова снимка",
    });
    setScanState("idle");
    setScanResult(null);
    setRecognizedName("");
  };

  const handleDeepSearchFromConfirmation = () => {
    // Close confirmation modal and open deep search modal
    setScanState("deep_search_prompt");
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
        
        {scanState === "deep_searching" && (
          <div className="text-center mb-6 animate-in fade-in duration-500" data-testid="status-deep-searching">
            <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
            <div className="text-lg font-medium text-foreground mb-2">
              Дълбоко търсене с AI визия...
            </div>
            <div className="text-sm text-muted-foreground">
              Това ще отнеме ~10 секунди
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
          onLongPress={handleLongPress}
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

      <DeepSearchModal
        open={scanState === "deep_search_prompt" || scanState === "deep_searching"}
        onConfirm={handleDeepSearchConfirm}
        onCancel={handleDeepSearchCancel}
        isSearching={scanState === "deep_searching"}
      />

      {scanResult && (
        <>
          <ConfirmationModal
            open={scanState === "confirm"}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
            onDeepSearch={handleDeepSearchFromConfirmation}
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
