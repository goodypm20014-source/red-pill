import AlternativeCard from '../AlternativeCard';

export default function AlternativeCardExample() {
  return (
    <div className="space-y-3 max-w-md">
      <AlternativeCard
        name="Doppelherz Collagen 11.000"
        keyIngredients="Колаген хидролизат (11 g), хондроитин (120 mg), витамин C"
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
        keyIngredients="Колаген пептиди (10 g), хиалуронова киселина (120 mg)"
        price={65.00}
        rating={75}
      />
    </div>
  );
}
