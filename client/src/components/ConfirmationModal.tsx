import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles } from "lucide-react";
import ProductCard from "./ProductCard";

// Thresholds for low confidence detection
const LOW_CONFIDENCE_THRESHOLD = 80;
const LOW_MATCH_SCORE_THRESHOLD = 70;

interface ConfirmationModalProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDeepSearch?: () => void;
  productName: string;
  composition: string;
  confidence: number;
  imageUrl?: string;
  matchScore?: number;
}

export default function ConfirmationModal({
  open,
  onConfirm,
  onCancel,
  onDeepSearch,
  productName,
  composition,
  confidence,
  imageUrl,
  matchScore,
}: ConfirmationModalProps) {
  // Always show image if available (important for AI Vision results)
  const showImage = !!imageUrl;
  const productNotFound = confidence === 0;
  const lowConfidence = confidence < LOW_CONFIDENCE_THRESHOLD || (matchScore !== undefined && matchScore < LOW_MATCH_SCORE_THRESHOLD);
  
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-confirmation">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl">
            {productNotFound ? "Продуктът не е намерен" : "Това ли е?"}
          </DialogTitle>
          <DialogDescription className="text-center">
            {productNotFound 
              ? "Искате ли да снимате състава на продукта за по-точна идентификация?"
              : "Моля потвърдете, че това е правилният продукт"
            }
          </DialogDescription>
        </DialogHeader>
        
        {showImage && (
          <div className="py-2" data-testid="image-verification">
            <div className="relative rounded-lg overflow-hidden border border-border">
              <img 
                key={imageUrl}
                src={`${imageUrl}?v=${imageUrl.split('/').pop()}`}
                alt="Снимка на продукта"
                className="w-full h-auto"
                data-testid="img-product-verification"
              />
              {matchScore !== undefined && (
                <Badge 
                  variant="secondary" 
                  className="absolute top-2 right-2"
                  data-testid="badge-match-score"
                >
                  Съвпадение: {matchScore}%
                </Badge>
              )}
            </div>
            {matchScore !== undefined && matchScore < LOW_MATCH_SCORE_THRESHOLD ? (
              <p className="text-sm text-muted-foreground text-center mt-2">
                Ниско качество на разпознаване - моля проверете снимката
              </p>
            ) : (
              <p className="text-sm text-muted-foreground text-center mt-2">
                Вашата снимка на продукта
              </p>
            )}
          </div>
        )}
        
        {!productNotFound && (
          <div className="py-4">
            <ProductCard
              name={productName}
              composition={composition}
              confidence={confidence}
              imageSrc={imageUrl}
            />
          </div>
        )}
        
        {productNotFound && (
          <div className="py-4 text-center">
            <p className="text-sm text-muted-foreground mb-2">
              Разпознато име:
            </p>
            <p className="text-lg font-semibold text-foreground" data-testid="text-recognized-name">
              {productName}
            </p>
          </div>
        )}
        
        <div className="flex flex-col gap-3">
          {onDeepSearch && (productNotFound || lowConfidence) && (
            <Button
              onClick={onDeepSearch}
              className="w-full gap-2"
              data-testid="button-deep-search"
            >
              <Sparkles className="w-4 h-4" />
              AI Визия
            </Button>
          )}
          
          {productNotFound ? (
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={onCancel}
                className="flex-1"
                data-testid="button-manual-input"
              >
                Ръчно въвеждане
              </Button>
              <Button
                onClick={onConfirm}
                className="flex-1"
                data-testid="button-second-scan"
              >
                Втора снимка
              </Button>
            </div>
          ) : (
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={onCancel}
                className="flex-1"
                data-testid="button-cancel-scan"
              >
                Не
              </Button>
              <Button
                onClick={onConfirm}
                className="flex-1"
                data-testid="button-confirm-scan"
              >
                Да
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
