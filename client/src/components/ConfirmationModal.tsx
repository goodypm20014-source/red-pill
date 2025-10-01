import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import ProductCard from "./ProductCard";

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
  const showImage = imageUrl && matchScore !== undefined && matchScore < 70;
  const productNotFound = confidence === 0;
  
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
                src={imageUrl} 
                alt="Снимка на продукта"
                className="w-full h-auto"
                data-testid="img-product-verification"
              />
              <Badge 
                variant="secondary" 
                className="absolute top-2 right-2"
                data-testid="badge-match-score"
              >
                Съвпадение: {matchScore}%
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground text-center mt-2">
              Ниско качество на разпознаване - моля проверете снимката
            </p>
          </div>
        )}
        
        {!productNotFound && (
          <div className="py-4">
            <ProductCard
              name={productName}
              composition={composition}
              confidence={confidence}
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
        
        {productNotFound ? (
          <div className="flex flex-col gap-3">
            {onDeepSearch && (
              <Button
                onClick={onDeepSearch}
                className="w-full"
                data-testid="button-deep-search"
              >
                🔮 AI Визия
              </Button>
            )}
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
      </DialogContent>
    </Dialog>
  );
}
