import { Card } from "@/components/ui/card";
import { CheckCircle2, AlertCircle, XCircle, LucideIcon } from "lucide-react";

interface RatingCriterionProps {
  icon: LucideIcon;
  label: string;
  score: number;
  maxScore?: number;
  reasoning?: string;
}

export default function RatingCriterion({ 
  icon: Icon, 
  label, 
  score, 
  maxScore = 100,
  reasoning
}: RatingCriterionProps) {
  const percentage = (score / maxScore) * 100;
  
  const getColor = () => {
    if (percentage >= 75) return "bg-chart-2/10 border-chart-2/20";
    if (percentage >= 50) return "bg-chart-3/10 border-chart-3/20";
    return "bg-destructive/10 border-destructive/20";
  };
  
  const getScoreColor = () => {
    if (percentage >= 75) return "text-chart-2";
    if (percentage >= 50) return "text-chart-3";
    return "text-destructive";
  };

  const getStatusIcon = () => {
    if (percentage >= 75) return <CheckCircle2 className="w-5 h-5 text-chart-2" />;
    if (percentage >= 50) return <AlertCircle className="w-5 h-5 text-chart-3" />;
    return <XCircle className="w-5 h-5 text-destructive" />;
  };

  return (
    <Card 
      className={`p-4 ${getColor()}`}
      data-testid={`criterion-${label}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3 flex-1">
          <Icon className="w-6 h-6 text-foreground flex-shrink-0" />
          <span className="font-medium text-foreground">{label}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-2xl font-bold ${getScoreColor()}`}>
            {score}
          </span>
          {getStatusIcon()}
        </div>
      </div>
      {reasoning && (
        <p className="text-sm text-muted-foreground mt-2 pl-9">
          {reasoning}
        </p>
      )}
    </Card>
  );
}
