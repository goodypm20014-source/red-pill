import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";

interface ImageZoomModalProps {
  open: boolean;
  onClose: () => void;
  imageUrl: string;
  productName: string;
}

export default function ImageZoomModal({
  open,
  onClose,
  imageUrl,
  productName,
}: ImageZoomModalProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent 
        className="sm:max-w-3xl max-h-[90vh] p-0 bg-black/95"
        data-testid="modal-image-zoom"
      >
        <div className="relative w-full h-full flex items-center justify-center p-4">
          <img
            src={imageUrl}
            alt={productName}
            className="max-w-full max-h-[85vh] object-contain"
            data-testid="img-zoomed"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
