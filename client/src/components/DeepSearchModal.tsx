import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Search, Clock } from "lucide-react";

interface DeepSearchModalProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  isSearching?: boolean;
}

export default function DeepSearchModal({
  open,
  onConfirm,
  onCancel,
  isSearching = false,
}: DeepSearchModalProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-deep-search">
        <DialogHeader>
          <DialogTitle className="text-center text-2xl flex items-center justify-center gap-2">
            <Search className="w-6 h-6" />
            Дълбоко търсене
          </DialogTitle>
          <DialogDescription className="text-center">
            {isSearching 
              ? "Моля изчакайте, анализирам снимката с AI визия..."
              : "Не успяхме да намерим продукта. Искате ли дълбоко търсене с AI визия? Ще отнеме около минута."
            }
          </DialogDescription>
        </DialogHeader>
        
        {isSearching ? (
          <div className="py-6 text-center">
            <div className="inline-flex items-center gap-3 text-muted-foreground">
              <Clock className="w-5 h-5 animate-spin" />
              <span className="text-sm">Дълбоко търсене в процес...</span>
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              Това ще отнеме ~60 секунди
            </p>
          </div>
        ) : (
          <>
            <div className="py-4 space-y-3">
              <div className="flex items-start gap-3 text-sm text-muted-foreground">
                <div className="mt-0.5">💡</div>
                <p>
                  AI визията ще анализира снимката директно и ще намери продукта дори при сложни дизайни и декоративни шрифтове.
                </p>
              </div>
              <div className="flex items-start gap-3 text-sm text-muted-foreground">
                <div className="mt-0.5">⏱️</div>
                <p>
                  Процесът отнема ~60 секунди и е ограничен, затова го използвайте само когато наистина ви трябва.
                </p>
              </div>
            </div>
            
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={onCancel}
                className="flex-1"
                data-testid="button-deep-search-cancel"
              >
                Не, благодаря
              </Button>
              <Button
                onClick={onConfirm}
                className="flex-1"
                data-testid="button-deep-search-confirm"
              >
                Да, започни търсене
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
