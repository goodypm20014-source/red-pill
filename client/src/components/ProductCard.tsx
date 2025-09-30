import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

interface ProductCardProps {
  name: string;
  composition: string;
  confidence: number;
  imageSrc?: string;
}

export default function ProductCard({ name, composition, confidence, imageSrc }: ProductCardProps) {
  return (
    <Card 
      className="flex gap-4 p-4 hover-elevate cursor-pointer"
      data-testid={`card-product-${name}`}
    >
      <div className="w-20 h-20 rounded-md bg-muted flex-shrink-0 overflow-hidden">
        {imageSrc ? (
          <img src={imageSrc} alt={name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
            No Image
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-foreground text-base line-clamp-2">
            {name}
          </h3>
          <Badge variant="secondary" className="flex-shrink-0">
            {confidence}%
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground line-clamp-2">
          {composition}
        </p>
      </div>
    </Card>
  );
}
