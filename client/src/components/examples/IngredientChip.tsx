import IngredientChip from '../IngredientChip';

export default function IngredientChipExample() {
  return (
    <div className="flex flex-wrap gap-2 max-w-md">
      <IngredientChip 
        name="Колаген"
        dosage="10 g"
        dailyPercentage={100}
      />
      <IngredientChip 
        name="Витамин C"
        dosage="80 mg"
        dailyPercentage={100}
      />
      <IngredientChip 
        name="Селен"
        dosage="55 mcg"
        dailyPercentage={100}
      />
      <IngredientChip 
        name="Магнезий"
        dosage="300 mg"
        dailyPercentage={80}
        warning={true}
      />
    </div>
  );
}
