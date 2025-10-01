import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import RatingCriterion from "./RatingCriterion";
import AlternativeCard from "./AlternativeCard";
import IngredientChip from "./IngredientChip";
import { Pill, Droplets, AlertTriangle, Users, Sparkles, FlaskConical, Building2, ShieldCheck, Coins } from "lucide-react";

interface AnalysisModalProps {
  open: boolean;
  onClose: () => void;
  productName: string;
  overallRating: number;
  productId?: string;
  initialAnalysis?: any;
}

export default function AnalysisModal({
  open,
  onClose,
  productName,
  overallRating,
  productId,
  initialAnalysis,
}: AnalysisModalProps) {
  // Fetch product details
  const { data: product, isLoading: productLoading } = useQuery({
    queryKey: ['/api/products', productId],
    enabled: !!productId && open,
  });

  // Fetch analysis details (use initialAnalysis if provided)
  const { data: analysis, isLoading: analysisLoading } = useQuery({
    queryKey: ['/api/analysis', productId],
    enabled: !!productId && open && !initialAnalysis,
    initialData: initialAnalysis,
  });

  // Fetch alternatives
  const { data: alternatives = [] } = useQuery({
    queryKey: ['/api/products'],
    enabled: open,
    select: (products) => {
      if (!analysis?.alternatives) return [];
      return products.filter((p: any) => 
        analysis.alternatives.includes(p.id)
      ).slice(0, 3);
    },
  });

  // Parse ingredients from composition
  const parseIngredients = (composition: string) => {
    const parts = composition.split(',').map(part => part.trim());
    return parts.map(part => {
      const match = part.match(/(.+?)\s*\((.+?)\)/);
      if (match) {
        return {
          name: match[1].trim(),
          dosage: match[2].trim(),
        };
      }
      return {
        name: part,
        dosage: '',
      };
    });
  };

  const ingredients = product ? parseIngredients(product.composition) : [];

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent 
        className="sm:max-w-2xl max-h-[90vh]"
        data-testid="modal-analysis"
      >
        <DialogHeader>
          <DialogTitle className="text-xl">{productName}</DialogTitle>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-3xl font-bold text-primary" data-testid="text-overall-rating">
              {analysis?.overallRating || overallRating || 0}
            </span>
            <span className="text-sm text-muted-foreground">/ 100</span>
          </div>
        </DialogHeader>
        
        <ScrollArea className="h-[70vh] pr-4">
          <div className="space-y-6">
            <section>
              <h3 className="font-semibold text-foreground mb-3">Съставки</h3>
              {productLoading ? (
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-8 w-32" />
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-8 w-36" />
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {ingredients.map((ingredient, idx) => (
                    <IngredientChip
                      key={idx}
                      name={ingredient.name}
                      dosage={ingredient.dosage}
                      dailyPercentage={100}
                    />
                  ))}
                </div>
              )}
            </section>

            <Separator />

            <section>
              <h3 className="font-semibold text-foreground mb-3">AI Оценка</h3>
              {analysisLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : analysis ? (
                <div className="space-y-3">
                  <RatingCriterion 
                    icon={Pill}
                    label="Активни съставки / пълнеж"
                    score={analysis.activeIngredientsScore}
                    reasoning={analysis.activeIngredientsReasoning}
                  />
                  <RatingCriterion 
                    icon={Droplets}
                    label="Терапевтична доза"
                    score={analysis.therapeuticDoseScore}
                    reasoning={analysis.therapeuticDoseReasoning}
                  />
                  <RatingCriterion 
                    icon={AlertTriangle}
                    label="Противопоказания"
                    score={analysis.contraindicationsScore}
                    reasoning={analysis.contraindicationsReasoning}
                  />
                  <RatingCriterion 
                    icon={Users}
                    label="Синергични съставки"
                    score={analysis.synergyScore}
                    reasoning={analysis.synergyReasoning}
                  />
                  <RatingCriterion 
                    icon={Sparkles}
                    label="Ефикасност на формата"
                    score={analysis.formEfficiencyScore}
                    reasoning={analysis.formEfficiencyReasoning}
                  />
                  <RatingCriterion 
                    icon={FlaskConical}
                    label="Научна обоснованост"
                    score={analysis.scientificEvidenceScore}
                    reasoning={analysis.scientificEvidenceReasoning}
                  />
                  <RatingCriterion 
                    icon={Building2}
                    label="Качество на производителя"
                    score={analysis.manufacturerQualityScore}
                    reasoning={analysis.manufacturerQualityReasoning}
                  />
                  <RatingCriterion 
                    icon={ShieldCheck}
                    label="Взаимодействие с лекарства"
                    score={analysis.drugInteractionsScore}
                    reasoning={analysis.drugInteractionsReasoning}
                  />
                  <RatingCriterion 
                    icon={Coins}
                    label="Съотношение цена-качество"
                    score={analysis.valueForMoneyScore}
                    reasoning={analysis.valueForMoneyReasoning}
                  />
                </div>
              ) : null}
            </section>

            <Separator />

            <section>
              <h3 className="font-semibold text-foreground mb-3">Топ 3 Алтернативи</h3>
              {alternatives.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-6">
                  Няма налични алтернативи
                </div>
              ) : (
                <div className="space-y-3">
                  {alternatives.map((alt: any) => (
                    <AlternativeCard
                      key={alt.id}
                      name={alt.name}
                      keyIngredients={alt.composition.substring(0, 100) + '...'}
                      price={alt.price}
                      rating={85}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
