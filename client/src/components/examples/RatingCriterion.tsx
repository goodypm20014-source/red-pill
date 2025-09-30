import RatingCriterion from '../RatingCriterion';
import { Pill, Droplets, AlertTriangle, Users, Sparkles } from 'lucide-react';

export default function RatingCriterionExample() {
  return (
    <div className="space-y-3 max-w-md">
      <RatingCriterion 
        icon={Pill}
        label="Активни съставки"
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
        score={65}
      />
      <RatingCriterion 
        icon={Users}
        label="Синергични съставки"
        score={78}
      />
      <RatingCriterion 
        icon={Sparkles}
        label="Форма на съставки"
        score={40}
      />
    </div>
  );
}
