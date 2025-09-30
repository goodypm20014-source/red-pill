import ProductCard from '../ProductCard';

export default function ProductCardExample() {
  return (
    <div className="space-y-4 max-w-md">
      <ProductCard 
        name="Liquid Collagen Pure Nutrition"
        composition="Хидролизиран колаген (10 g), витамин C (80 mg), витамин K (75 mcg)"
        confidence={95}
      />
      <ProductCard 
        name="Ashwagandha"
        composition="Екстракт от корен ашваганда (450 mg, 5% витанолиди)"
        confidence={87}
      />
    </div>
  );
}
