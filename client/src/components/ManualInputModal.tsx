import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Brain, Search } from "lucide-react";

interface ManualInputModalProps {
  open: boolean;
  onSearch: (manufacturer: string, productName: string) => void;
  onCancel: () => void;
}

export default function ManualInputModal({
  open,
  onSearch,
  onCancel,
}: ManualInputModalProps) {
  const [manufacturer, setManufacturer] = useState("");
  const [productName, setProductName] = useState("");

  const handleSearch = () => {
    if (manufacturer.trim() || productName.trim()) {
      onSearch(manufacturer.trim(), productName.trim());
      setManufacturer("");
      setProductName("");
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-manual-input">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl flex items-center justify-center gap-2">
            <Brain className="w-6 h-6 text-primary" />
            Изкуственият интелект има нужда от помощ
          </DialogTitle>
          <DialogDescription className="text-center text-base pt-2">
            Моля въведете производителя и името на продукта
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="manufacturer">Производител (опционално)</Label>
            <Input
              id="manufacturer"
              placeholder="напр. Cellucor, BioTech, Scitec..."
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              onKeyPress={handleKeyPress}
              data-testid="input-manufacturer"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="product-name">Име на продукта *</Label>
            <Input
              id="product-name"
              placeholder="напр. C4 Sport, Whey Protein..."
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              onKeyPress={handleKeyPress}
              data-testid="input-product-name"
              autoFocus
            />
          </div>
        </div>
        
        <div className="flex gap-3">
          <Button
            variant="outline"
            onClick={onCancel}
            className="flex-1"
            data-testid="button-cancel-manual"
          >
            Отказ
          </Button>
          <Button
            onClick={handleSearch}
            className="flex-1"
            disabled={!manufacturer.trim() && !productName.trim()}
            data-testid="button-search-manual"
          >
            <Search className="w-4 h-4 mr-2" />
            Търси
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
