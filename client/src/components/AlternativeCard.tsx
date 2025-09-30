import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight } from "lucide-react";

interface AlternativeCardProps {
  name: string;
  keyIngredients: string;
  price: number;
  rating: number;
}

export default function AlternativeCard({ 
  name, 
  keyIngredients, 
  price, 
  rating 
}: AlternativeCardProps) {
  const getRatingColor = () => {
    if (rating >= 80) return "bg-chart-2 text-white";
    if (rating >= 60) return "bg-chart-3 text-white";
    return "bg-destructive text-white";
  };

  return (
    <Card 
      className="p-4 hover-elevate active-elevate-2 cursor-pointer"
      data-testid={`card-alternative-${name}`}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <h4 className="font-semibold text-foreground text-sm flex-1 line-clamp-2">
          {name}
        </h4>
        <Badge className={getRatingColor()}>
          {rating}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
        {keyIngredients}
      </p>
      <div className="flex items-center justify-between">
        <span className="text-lg font-bold text-primary">
          {price.toFixed(2)} лв
        </span>
        <button 
          className="text-sm text-primary flex items-center gap-1 hover-elevate px-2 py-1 rounded"
          onClick={(e) => {
            e.stopPropagation();
            console.log('View more:', name);
          }}
        >
          Виж повече
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </Card>
  );
}
