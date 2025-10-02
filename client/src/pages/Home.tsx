import { useState, useRef } from "react";
import AppLogo from "@/components/AppLogo";
import CameraButton from "@/components/CameraButton";
import OfflineIndicator from "@/components/OfflineIndicator";
import ConfirmationModal from "@/components/ConfirmationModal";
import AnalysisModal from "@/components/AnalysisModal";
import ManualInputModal from "@/components/ManualInputModal";
import DeepSearchModal from "@/components/DeepSearchModal";
import { visionScanImage, searchOnline } from "@/lib/ocr";
import { uploadProductImage } from "@/lib/imageCompression";
import { computeDHash } from "@/lib/perceptual-hash";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Loader2, Database, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Product } from "@shared/schema";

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
  const [productsSheetOpen, setProductsSheetOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load database stats
  const { data: stats } = useQuery<{ productsCount: number }>({
    queryKey: ['/api/stats'],
  });

  // Load all products when sheet is open
  const { data: allProducts, isLoading: isLoadingProducts } = useQuery<Product[]>({
    queryKey: ['/api/products'],
    enabled: productsSheetOpen,
  });

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setScanState("processing");
      setRecognizedName("");
      setSelectedFile(file);
      
      // STEP 1: Try perceptual hash matching FIRST (saves AI credits!)
      console.log('🔍 Computing image hash for local matching...');
      const imageHash = await computeDHash(file);
      
      const hashResponse = await fetch('/api/images/search-by-hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hash: imageHash, maxDistance: 8 })
      });
      
      if (hashResponse.ok) {
        const hashResult = await hashResponse.json();
        
        if (hashResult.found && hashResult.confidence === 'strong') {
          // Strong hash match found! Skip AI Vision entirely
          console.log(`✅ Local hash match found! Distance: ${hashResult.distance}, Product: ${hashResult.product.name}`);
          
          setRecognizedName(hashResult.product.name);
          setScanState("recognized");
          await new Promise(resolve => setTimeout(resolve, 1500));
          
          // Get analysis
          const analysisResponse = await fetch(`/api/analysis/${hashResult.product.id}`);
          const analysis = analysisResponse.ok ? await analysisResponse.json() : null;
          
          setScanResult({
            productName: hashResult.product.name,
            composition: hashResult.product.composition,
            confidence: 95,
            productId: hashResult.product.id,
            analysis,
            imageUrl: hashResult.image.imageUrl,
            matchScore: hashResult.image.matchScore,
          });
          setScanState("confirm");
          return;
        } else {
          console.log('❌ No strong hash match, proceeding to AI Vision...');
        }
      }
      
      // STEP 2: No hash match - use Gemini Vision (costs credits)
      console.log('📸 Using Gemini Vision for recognition...');
      
      const visionResult = await visionScanImage(file);
      const recognizedProductName = visionResult.visionData?.name || "Не е разпознат";
      
      // Show recognized name
      setRecognizedName(recognizedProductName);
      setScanState("recognized");
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Check if detected product is a medicine
      if (visionResult.isMedicine) {
        toast({
          title: "Лекарство!",
          description: "Не предлагаме информация за лекарствени продукти.",
          variant: "destructive",
        });
        setScanState("idle");
        return;
      }
      
      if (visionResult.found && visionResult.product) {
        // Product found in database
        let imageUrl: string | undefined;
        let matchScore: number | undefined;
        
        if (visionResult.bestImage) {
          // Use existing image from database
          imageUrl = visionResult.bestImage.imageUrl;
          matchScore = visionResult.bestImage.matchScore;
        } else {
          // Upload new image
          try {
            const uploadResult = await uploadProductImage(
              visionResult.product.id,
              file,
              recognizedProductName
            );
            imageUrl = uploadResult.imageUrl;
            matchScore = uploadResult.matchScore;
            
            // Show upgrade feedback
            if (uploadResult.message) {
              toast({
                title: uploadResult.imageUpgraded ? "Снимката е обновена" : "Снимка запазена",
                description: uploadResult.message,
                variant: uploadResult.imageUpgraded ? "default" : "default",
              });
            }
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
        // Product not found - show confirmation
        setScanResult({
          productName: recognizedProductName,
          composition: "",
          confidence: 0,
          productId: undefined,
        });
        setScanState("confirm");
        return;
      }
    } catch (error: any) {
      console.error('Scan error:', error);
      
      toast({
        title: "Грешка при сканиране",
        description: error.message || "Моля, опитайте отново",
        variant: "destructive",
      });
      
      setScanState("idle");
    } finally {
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleCameraClick = () => {
    // Check if offline - Gemini Vision requires internet
    if (!navigator.onLine) {
      toast({
        title: "Няма интернет връзка",
        description: "За разпознаване с AI е необходим интернет. Може да въведете ръчно.",
        variant: "destructive",
      });
      setScanState("manual_input");
      return;
    }
    
    // On mobile devices, capture="environment" will show camera/gallery menu
    // On desktop, just open file picker
    if (fileInputRef.current) {
      // Detect if mobile device
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      
      if (isMobile) {
        // Mobile: capture attribute is already set, will show native menu
        fileInputRef.current.setAttribute('capture', 'environment');
      } else {
        // Desktop: remove capture to avoid confusion (no camera menu available)
        fileInputRef.current.removeAttribute('capture');
      }
      
      fileInputRef.current.click();
    }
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
      // Product found and confirmed - close confirmation modal first, then show analysis
      // Use intermediate state to close ConfirmationModal
      setScanState("idle");
      // After delay, open AnalysisModal (prevents Dialog layering conflict)
      setTimeout(() => {
        setScanState("analysis");
      }, 150);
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

  const handleManualSearch = async (manufacturerOrQuery: string, productName?: string) => {
    try {
      setScanState("searching");
      
      // Combine manufacturer and product name for search
      const searchQuery = productName 
        ? [manufacturerOrQuery, productName].filter(Boolean).join(' ')
        : manufacturerOrQuery;
      
      // Layer 1: Simple fuzzy search in database (NOT OCR analysis)
      const searchResponse = await fetch(`/api/products/search?q=${encodeURIComponent(searchQuery)}`);
      const products = await searchResponse.json();
      
      if (products && products.length > 0) {
        // Found in database! Use first result
        const product = products[0];
        
        // Check if the found product is a medicine
        if (product.isMedicine === 1) {
          toast({
            title: "Лекарство!",
            description: "Не предлагаме информация за лекарствени продукти.",
            variant: "destructive",
          });
          setScanState("idle");
          return;
        }
        
        setScanResult({
          productName: product.name,
          composition: product.composition,
          confidence: 95,
          productId: product.id,
          analysis: null, // Analysis will be loaded after confirmation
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
        
        // Invalidate stats cache to update product count
        queryClient.invalidateQueries({ queryKey: ['/api/stats'] });
        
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

      // Invalidate stats cache (vision search may add new products)
      queryClient.invalidateQueries({ queryKey: ['/api/stats'] });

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
          
          // Show upgrade feedback
          if (uploadResult.message) {
            toast({
              title: uploadResult.imageUpgraded ? "Снимката е обновена" : "Снимка запазена",
              description: uploadResult.message,
            });
          }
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

  const handleScanComposition = () => {
    // Check if offline - Gemini Vision requires internet
    if (!navigator.onLine) {
      toast({
        title: "Няма интернет връзка",
        description: "За разпознаване с AI е необходим интернет.",
        variant: "destructive",
      });
      return;
    }
    
    // Switch to composition scan mode
    setScanMode("composition");
    
    // Trigger camera after brief delay
    setTimeout(() => {
      if (fileInputRef.current) {
        fileInputRef.current.click();
      }
    }, 300);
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

      {/* Database stats banner - now a button */}
      {stats?.productsCount !== undefined && (
        <div className="flex justify-center py-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setProductsSheetOpen(true)}
            className="text-sm text-muted-foreground hover:text-foreground gap-2"
            data-testid="button-show-products"
          >
            <Database className="w-4 h-4" />
            <span data-testid="text-products-count">
              {stats.productsCount.toLocaleString('bg-BG')} продукта в базата
            </span>
          </Button>
        </div>
      )}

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
        
        {/* Manual search input - always visible */}
        <div className="w-full max-w-md mb-6">
          <div className="relative">
            <Input
              type="text"
              placeholder="Търси продукт по име (напр. Vitamin C, Магнезий)..."
              className="pr-10"
              disabled={scanState !== "idle"}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                  handleManualSearch(e.currentTarget.value.trim());
                  e.currentTarget.value = '';
                }
              }}
              data-testid="input-manual-search"
            />
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          </div>
          <div className="text-xs text-muted-foreground text-center mt-2">
            ИЛИ сканирайте етикета с бутона отдолу
          </div>
        </div>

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
            key={`confirm-${scanResult.productId || 'unknown'}-${Date.now()}`}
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
            key={`analysis-${scanResult.productId || 'unknown'}-${Date.now()}`}
            open={scanState === "analysis"}
            onClose={handleAnalysisClose}
            productName={scanResult.productName}
            overallRating={scanResult.analysis?.overallRating || 0}
            productId={scanResult.productId}
            initialAnalysis={scanResult.analysis}
            onScanComposition={handleScanComposition}
          />
        </>
      )}

      {/* Analysis modal for products from database sheet */}
      {selectedProduct && (
        <AnalysisModal
          key={`sheet-${selectedProduct.id}-${Date.now()}`}
          open={true}
          onClose={() => setSelectedProduct(null)}
          productName={selectedProduct.name}
          overallRating={selectedProduct.analysis?.overallRating || 0}
          productId={selectedProduct.id}
          initialAnalysis={selectedProduct.analysis}
        />
      )}

      {/* Products list sheet */}
      <Sheet open={productsSheetOpen} onOpenChange={setProductsSheetOpen}>
        <SheetContent side="bottom" className="h-[80vh]">
          <SheetHeader>
            <SheetTitle data-testid="text-sheet-title">
              Продукти в базата
            </SheetTitle>
            <SheetDescription data-testid="text-sheet-description">
              {stats?.productsCount !== undefined && (
                `Общо ${stats.productsCount.toLocaleString('bg-BG')} добавки`
              )}
            </SheetDescription>
          </SheetHeader>
          
          <ScrollArea className="h-[calc(80vh-8rem)] mt-6 pb-safe">
            {isLoadingProducts ? (
              <div className="flex items-center justify-center py-8" data-testid="status-loading-products">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : allProducts && allProducts.length > 0 ? (
              <ul className="list-none space-y-2 pr-4" role="list" aria-label="Списък с продукти">
                {allProducts.map((product) => (
                  <li
                    key={product.id}
                    className="p-4 rounded-md border bg-card hover-elevate cursor-pointer"
                    data-testid={`product-item-${product.id}`}
                    onClick={() => {
                      setProductsSheetOpen(false);
                      setTimeout(() => setSelectedProduct(product), 150);
                    }}
                  >
                    <div className="font-medium text-foreground" data-testid={`product-name-${product.id}`}>
                      {product.name}
                    </div>
                    {product.composition && (
                      <div className="text-sm text-muted-foreground mt-1 line-clamp-2">
                        {product.composition}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-center py-8 text-muted-foreground" data-testid="text-no-products">
                Няма продукти в базата
              </div>
            )}
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </div>
  );
}
