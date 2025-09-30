import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ProductCard from "./ProductCard";

interface ConfirmationModalProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  productName: string;
  composition: string;
  confidence: number;
}

export default function ConfirmationModal({
  open,
  onConfirm,
  onCancel,
  productName,
  composition,
  confidence,
}: ConfirmationModalProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-confirmation">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl">Това ли е?</DialogTitle>
          <DialogDescription className="text-center">
            Моля потвърдете, че това е правилният продукт
          </DialogDescription>
        </DialogHeader>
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
