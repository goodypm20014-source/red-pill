import { useState } from "react";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import RatingCriterion from "./RatingCriterion";
import AlternativeCard from "./AlternativeCard";
import IngredientChip from "./IngredientChip";
import ImageZoomModal from "./ImageZoomModal";
import { Pill, Droplets, AlertTriangle, Users, Sparkles, FlaskConical, Building2, ShieldCheck, Coins, Camera } from "lucide-react";
import { isGenericAnalysis, getGenericAnalysisMessage } from "@/lib/analysis-utils";

interface AnalysisModalProps {
  open: boolean;
  onClose: () => void;
  productName: string;
  overallRating: number;
  productId?: string;
  initialAnalysis?: any;
  onScanComposition?: () => void;
}

export default function AnalysisModal({
  open,
  onClose,
  productName,
  overallRating,
  productId,
  initialAnalysis,
  onScanComposition,
}: AnalysisModalProps) {
  const [imageZoomOpen, setImageZoomOpen] = useState(false);

  // Fetch product details with embedded analysis
  const { data: product, isLoading: productLoading } = useQuery<any>({
    queryKey: ['/api/products', productId, 'detail'],
    queryFn: async () => {
      const res = await fetch(`/api/products/${productId}`);
      if (!res.ok) throw new Error('Failed to fetch product');
      return res.json();
    },
    enabled: !!productId && open,
  });

  // Use analysis from product or initialAnalysis prop
  const analysis = product?.analysis || initialAnalysis;
  const analysisLoading = productLoading;
  
  // Determine data source
  const dataSource = product?.analysis ? 'database' : initialAnalysis ? 'ai_fresh' : 'none';
  
  console.log('📊 AnalysisModal data:', { 
    hasProduct: !!product, 
    hasProductAnalysis: !!product?.analysis, 
    hasInitialAnalysis: !!initialAnalysis,
    dataSource,
    productId 
  });

  // Fetch alternatives
  const { data: alternatives = [] } = useQuery<any[]>({
    queryKey: ['/api/products'],
    enabled: open,
    select: (products: any[]) => {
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
        <DialogHeader className="pr-10">
          <div className="flex items-start gap-3">
            {product?.bestImage?.imageUrl && (
              <div 
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-md bg-muted flex-shrink-0 overflow-hidden cursor-pointer hover-elevate active-elevate-2"
                onClick={() => setImageZoomOpen(true)}
                data-testid="thumbnail-product"
              >
                <img 
                  src={product.bestImage.imageUrl} 
                  alt={productName} 
                  className="w-full h-full object-cover"
                  data-testid="img-product"
                />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <DialogTitle className="text-lg sm:text-xl leading-tight break-words pr-1">{productName}</DialogTitle>
              <div className="flex items-center gap-2 sm:gap-3 mt-1.5 flex-wrap">
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="text-2xl sm:text-3xl font-bold text-primary" data-testid="text-overall-rating">
                    {analysis?.overallRating || overallRating || 0}
                  </span>
                  <span className="text-xs sm:text-sm text-muted-foreground">/ 100</span>
                </div>
                {dataSource !== 'none' && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground flex-shrink-0" data-testid="text-data-source">
                    {dataSource === 'database' ? 'От базата' : 'AI анализ'}
                  </span>
                )}
              </div>
            </div>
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

            {/* Generic analysis alert - show "Scan Ingredients" button */}
            {analysis && isGenericAnalysis(analysis) && onScanComposition && (
              <Alert className="border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30">
                <Camera className="h-4 w-4 text-amber-600 dark:text-amber-500" />
                <AlertDescription className="flex items-center justify-between gap-4">
                  <span className="text-sm text-amber-800 dark:text-amber-200 flex-1">
                    {getGenericAnalysisMessage(analysis)}
                  </span>
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => {
                      onClose();
                      onScanComposition();
                    }}
                    className="flex-shrink-0"
                    data-testid="button-scan-composition"
                  >
                    <Camera className="h-4 w-4 mr-2" />
                    Снимай съставките
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Extended narrative sections */}
            {analysis && (analysis.composition || analysis.dosage || analysis.efficacy || 
                         analysis.advantages || analysis.disadvantages || analysis.absorption || 
                         analysis.contraindicationsDetailed || analysis.usageRecommendations || 
                         analysis.summary) && (
              <>
                <section>
                  <h3 className="font-semibold text-foreground mb-4">📋 Детайлен анализ</h3>
                  <div className="space-y-6">
                    {analysis.composition && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Състав и съставки</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.composition}</p>
                      </div>
                    )}
                    
                    {analysis.dosage && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Дозировка и приложение</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.dosage}</p>
                      </div>
                    )}
                    
                    {analysis.efficacy && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Ефикасност и научна база</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.efficacy}</p>
                      </div>
                    )}
                    
                    {analysis.advantages && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Предимства</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.advantages}</p>
                      </div>
                    )}
                    
                    {analysis.disadvantages && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Недостатъци и ограничения</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.disadvantages}</p>
                      </div>
                    )}
                    
                    {analysis.absorption && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Усвояемост и синергия</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.absorption}</p>
                      </div>
                    )}
                    
                    {analysis.contraindicationsDetailed && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Противопоказания (детайлно)</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.contraindicationsDetailed}</p>
                      </div>
                    )}
                    
                    {analysis.usageRecommendations && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Препоръки за употреба</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.usageRecommendations}</p>
                      </div>
                    )}
                    
                    {analysis.summary && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Обобщение</h4>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap">{analysis.summary}</p>
                      </div>
                    )}
                  </div>
                </section>

                <Separator />
              </>
            )}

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

      {/* Image zoom modal */}
      {product?.bestImage?.imageUrl && (
        <ImageZoomModal
          open={imageZoomOpen}
          onClose={() => setImageZoomOpen(false)}
          imageUrl={product.bestImage.imageUrl}
          productName={productName}
        />
      )}
    </Dialog>
  );
}
