import { useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Camera, X } from "lucide-react";

interface CompositionScanModalProps {
  open: boolean;
  onClose: () => void;
  onScanComposition: () => void;
  productName: string;
  imageUrl?: string;
}

export default function CompositionScanModal({
  open,
  onClose,
  onScanComposition,
  productName,
  imageUrl,
}: CompositionScanModalProps) {
  // Scroll to top when modal opens
  useEffect(() => {
    if (open) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()} modal={true}>
      <DialogContent className="sm:max-w-md" data-testid="modal-composition-scan">
        <DialogHeader>
          <DialogTitle>Съставките не са видими</DialogTitle>
          <DialogDescription>
            За по-точен анализ, снимай съставките на продукта от етикета.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {imageUrl && (
            <div className="flex justify-center">
              <img
                src={imageUrl}
                alt={productName}
                className="w-32 h-32 object-cover rounded-lg"
              />
            </div>
          )}

          <div className="bg-muted rounded-lg p-4">
            <h3 className="font-semibold mb-2">{productName}</h3>
            <p className="text-sm text-muted-foreground">
              Снимката показва името на продукта, но съставките не са видими. 
              Снимай гърба на опаковката където са изброени съставките за по-детайлен анализ.
            </p>
          </div>

          <div className="flex gap-3">
            <Button
              onClick={onScanComposition}
              className="flex-1"
              data-testid="button-scan-composition"
            >
              <Camera className="mr-2 h-4 w-4" />
              Снимай съставките
            </Button>
            <Button
              onClick={onClose}
              variant="outline"
              className="flex-1"
              data-testid="button-skip"
            >
              <X className="mr-2 h-4 w-4" />
              Пропусни
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
