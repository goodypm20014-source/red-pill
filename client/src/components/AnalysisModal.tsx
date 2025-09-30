import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import RatingCriterion from "./RatingCriterion";
import AlternativeCard from "./AlternativeCard";
import IngredientChip from "./IngredientChip";
import { Pill, Droplets, AlertTriangle, Users, Sparkles } from "lucide-react";

interface AnalysisModalProps {
  open: boolean;
  onClose: () => void;
  productName: string;
  overallRating: number;
}

export default function AnalysisModal({
  open,
  onClose,
  productName,
  overallRating,
}: AnalysisModalProps) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent 
        className="sm:max-w-2xl max-h-[90vh]"
        data-testid="modal-analysis"
      >
        <DialogHeader>
          <DialogTitle className="text-xl">{productName}</DialogTitle>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-3xl font-bold text-primary">{overallRating}</span>
            <span className="text-sm text-muted-foreground">/ 100</span>
          </div>
        </DialogHeader>
        
        <ScrollArea className="h-[70vh] pr-4">
          <div className="space-y-6">
            <section>
              <h3 className="font-semibold text-foreground mb-3">Съставки</h3>
              <div className="flex flex-wrap gap-2">
                <IngredientChip name="Колаген" dosage="10 g" dailyPercentage={100} />
                <IngredientChip name="Витамин C" dosage="80 mg" dailyPercentage={100} />
                <IngredientChip name="Витамин K" dosage="75 mcg" dailyPercentage={100} />
                <IngredientChip name="Селен" dosage="55 mcg" dailyPercentage={100} />
              </div>
            </section>

            <Separator />

            <section>
              <h3 className="font-semibold text-foreground mb-3">AI Оценка</h3>
              <div className="space-y-3">
                <RatingCriterion 
                  icon={Pill}
                  label="Активни съставки / пълнеж"
                  score={85}
                />
                <RatingCriterion 
                  icon={Droplets}
                  label="Терапевтична доза"
                  score={92}
                />
                <RatingCriterion 
                  icon={AlertTriangle}
                  label="Противопоказания"
                  score={95}
                />
                <RatingCriterion 
                  icon={Users}
                  label="Синергични съставки"
                  score={78}
                />
                <RatingCriterion 
                  icon={Sparkles}
                  label="Ефикасност на формата"
                  score={88}
                />
              </div>
            </section>

            <Separator />

            <section>
              <h3 className="font-semibold text-foreground mb-3">Топ 3 Алтернативи</h3>
              <div className="space-y-3">
                <AlternativeCard
                  name="Doppelherz Collagen 11.000"
                  keyIngredients="Колаген хидролизат (11 g), хондроитин, витамин C"
                  price={70.00}
                  rating={88}
                />
                <AlternativeCard
                  name="ProtoCol Collagen"
                  keyIngredients="Колаген FORTIGEL (10 g), витамин C (80 mg)"
                  price={60.00}
                  rating={82}
                />
                <AlternativeCard
                  name="F14+ Collagen"
                  keyIngredients="Колаген пептиди, хиалуронова киселина, витамини"
                  price={65.00}
                  rating={75}
                />
              </div>
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
