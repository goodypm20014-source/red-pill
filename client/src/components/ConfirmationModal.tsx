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
  productName,
  composition,
  confidence,
  imageUrl,
  matchScore,
}: ConfirmationModalProps) {
  const showImage = imageUrl && matchScore !== undefined && matchScore < 70;
  
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-confirmation">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl">Това ли е?</DialogTitle>
          <DialogDescription className="text-center">
            Моля потвърдете, че това е правилният продукт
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
        
        <div className="py-4">
          <ProductCard
            name={productName}
            composition={composition}
            confidence={confidence}
          />
        </div>
        <div className="flex gap-3">
          <Button
            variant="outline"
            onClick={onCancel}
            className="flex-1"
            data-testid="button-cancel"
          >
            Не
          </Button>
          <Button
            onClick={onConfirm}
            className="flex-1"
            data-testid="button-confirm"
          >
            Да
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
