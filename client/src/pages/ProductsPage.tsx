import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Search, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth-context";

interface Product {
  id: string;
  name: string;
  composition: string;
  isMedicine: number;
  createdAt: Date;
  bestImageId: string | null;
}

interface ProductImage {
  id: string;
  imageUrl: string;
  matchScore: number;
}

export default function ProductsPage() {
  const [, setLocation] = useLocation();
  const { isPaidUser } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");

  const { data: products, isLoading } = useQuery<Product[]>({
    queryKey: ['/api/products/all'],
    enabled: isPaidUser,
  });

  if (!isPaidUser) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Достъп отказан</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground mb-4">
              Разглеждането на базата данни е достъпно само за платени потребители.
            </p>
            <Button onClick={() => setLocation('/')} className="w-full">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Към начало
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredProducts = products?.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  ) || [];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation('/')}
            data-testid="button-back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-semibold">База данни с продукти</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Търси продукт..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
              data-testid="input-search"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <div className="grid gap-3">
            {filteredProducts.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  {searchQuery ? "Няма намерени продукти" : "Базата данни е празна"}
                </CardContent>
              </Card>
            ) : (
              filteredProducts.map((product) => (
                <Card 
                  key={product.id} 
                  className="hover-elevate cursor-pointer transition-all"
                  onClick={() => setLocation(`/product/${product.id}`)}
                  data-testid={`card-product-${product.id}`}
                >
                  <div className="flex gap-4 p-4">
                    {product.bestImageId ? (
                      <img
                        src={`/api/product-images/${product.bestImageId}`}
                        alt={product.name}
                        className="w-20 h-20 object-cover rounded-md flex-shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-20 h-20 bg-muted rounded-md flex items-center justify-center flex-shrink-0">
                        <span className="text-muted-foreground text-xs">Няма снимка</span>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-base mb-1">{product.name}</h3>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {product.composition}
                      </p>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
