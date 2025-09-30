import { Badge } from "@/components/ui/badge";

interface IngredientChipProps {
  name: string;
  dosage: string;
  dailyPercentage?: number;
  warning?: boolean;
}

export default function IngredientChip({ 
  name, 
  dosage, 
  dailyPercentage,
  warning = false 
}: IngredientChipProps) {
  return (
    <Badge 
      variant={warning ? "destructive" : "secondary"}
      className="px-3 py-1.5 text-sm font-normal whitespace-nowrap"
      data-testid={`chip-ingredient-${name}`}
    >
      <span className="font-semibold">{name}</span>
      <span className="mx-1">•</span>
      <span>{dosage}</span>
      {dailyPercentage && (
        <span className="ml-1 text-xs opacity-70">
          ({dailyPercentage}% RDA)
        </span>
      )}
    </Badge>
  );
}
