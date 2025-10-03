import { useParams, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Loader2 } from "lucide-react";
import AnalysisModal from "@/components/AnalysisModal";
import { useState } from "react";

interface Product {
  id: string;
  name: string;
  composition: string;
  dosage: string;
  price: number;
  bestImage?: {
    imageUrl: string;
    matchScore: number;
  };
  analysis?: {
    overallRating: number;
    scores: any;
    reasoning: any;
  };
}

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const [showAnalysis, setShowAnalysis] = useState(false);

  const { data: product, isLoading } = useQuery<Product>({
    queryKey: ['/api/products', id],
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <Card className="max-w-md p-6 text-center">
          <h2 className="text-xl font-semibold mb-2">Продуктът не е намерен</h2>
          <p className="text-muted-foreground mb-4">
            Този продукт не съществува в базата данни.
          </p>
          <Button onClick={() => setLocation('/products')}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Обратно към списъка
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation('/products')}
            data-testid="button-back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-semibold line-clamp-1">{product.name}</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-4xl">
        <Card className="p-6">
          <div className="flex gap-6 mb-6">
            {product.bestImage ? (
              <img
                src={product.bestImage.imageUrl}
                alt={product.name}
                className="w-32 h-32 object-cover rounded-lg flex-shrink-0"
              />
            ) : (
              <div className="w-32 h-32 bg-muted rounded-lg flex items-center justify-center flex-shrink-0">
                <span className="text-muted-foreground">Няма снимка</span>
              </div>
            )}
            <div className="flex-1">
              <h2 className="text-2xl font-bold mb-2">{product.name}</h2>
              <p className="text-muted-foreground mb-1">
                <span className="font-semibold">Форма:</span> {product.dosage}
              </p>
              {product.price > 0 && (
                <p className="text-muted-foreground">
                  <span className="font-semibold">Цена:</span> {product.price} лв
                </p>
              )}
            </div>
          </div>

          <div className="mb-6">
            <h3 className="font-semibold mb-2">Състав:</h3>
            <p className="text-muted-foreground">{product.composition}</p>
          </div>

          <Button
            onClick={() => setShowAnalysis(true)}
            className="w-full"
            data-testid="button-view-analysis"
          >
            Виж анализа
          </Button>
        </Card>
      </main>

      {showAnalysis && (
        <AnalysisModal
          open={true}
          onClose={() => setShowAnalysis(false)}
          productName={product.name}
          overallRating={product.analysis?.overallRating || 0}
          productId={product.id}
          initialAnalysis={product.analysis}
          imageUrl={product.bestImage?.imageUrl}
        />
      )}
    </div>
  );
}
