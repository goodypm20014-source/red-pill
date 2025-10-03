import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Loader2, Mail, Phone, User, MapPin, Globe } from "lucide-react";
import { Link, useLocation } from "wouter";
import AppLogo from "@/components/AppLogo";
import { useAuth } from "@/lib/auth-context";
import { queryClient } from "@/lib/queryClient";

export default function RegisterPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { refreshSession } = useAuth();
  const [step, setStep] = useState<"input" | "verify">("input");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [demoPin, setDemoPin] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, phoneNumber, name, gender, city, country }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast({
          variant: "destructive",
          title: "Грешка",
          description: data.error || "Възникна проблем при регистрацията",
        });
        return;
      }

      if (data.demoMode && data.demoPin) {
        setDemoPin(data.demoPin);
        toast({
          title: "DEMO MODE",
          description: `Вашият PIN код е: ${data.demoPin}`,
        });
      } else {
        toast({
          title: "SMS изпратен",
          description: "Проверете телефона си за код за потвърждение",
        });
      }

      setStep("verify");
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Грешка",
        description: "Не може да се свърже със сървъра",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, phoneNumber, pinCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast({
          variant: "destructive",
          title: "Грешка",
          description: data.error || "Невалиден код",
        });
        return;
      }

      // Invalidate session cache to force reload with new subscription tier
      queryClient.invalidateQueries({ queryKey: ['/api/auth/session'] });
      await refreshSession();
      
      toast({
        title: `Здравей, ${name}!`,
        description: "Вашият акаунт е създаден успешно",
      });

      setTimeout(() => {
        setLocation("/");
      }, 1500);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Грешка",
        description: "Не може да се свърже със сървъра",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <AppLogo />
        </div>

        <Card data-testid="card-register">
          <CardHeader>
            <CardTitle>
              {step === "input" ? "Регистрация" : "Потвърждение"}
            </CardTitle>
            <CardDescription>
              {step === "input"
                ? "Въведете имейл и телефон за създаване на акаунт"
                : "Въведете 4-цифрения код, изпратен на вашия телефон"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {step === "input" ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Име</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="name"
                      type="text"
                      placeholder="Иван Петров"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="pl-10"
                      data-testid="input-name"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="gender">Пол</Label>
                  <Select value={gender} onValueChange={setGender} required>
                    <SelectTrigger id="gender" data-testid="select-gender">
                      <SelectValue placeholder="Избери пол" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Мъж</SelectItem>
                      <SelectItem value="female">Жена</SelectItem>
                      <SelectItem value="other">Друго</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Имейл</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="ivan@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="pl-10"
                      data-testid="input-email"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="phone">Телефон</Label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="+359 888 123 456"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      required
                      className="pl-10"
                      data-testid="input-phone"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="city">Град</Label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="city"
                      type="text"
                      placeholder="София"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      required
                      className="pl-10"
                      data-testid="input-city"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="country">Държава</Label>
                  <div className="relative">
                    <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="country"
                      type="text"
                      placeholder="България"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      required
                      className="pl-10"
                      data-testid="input-country"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || !gender}
                  data-testid="button-register"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Изпращане...
                    </>
                  ) : (
                    "Продължи"
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerify} className="space-y-4">
                {demoPin && (
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 p-3 rounded-md text-sm">
                    <p className="font-medium">DEMO MODE</p>
                    <p className="text-muted-foreground">PIN: {demoPin}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="pin">4-цифрен код</Label>
                  <Input
                    id="pin"
                    type="text"
                    placeholder="1234"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    required
                    maxLength={4}
                    className="text-center text-2xl tracking-widest"
                    data-testid="input-pin"
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || pinCode.length !== 4}
                  data-testid="button-verify"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Проверка...
                    </>
                  ) : (
                    "Потвърди"
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setStep("input")}
                  data-testid="button-back"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Назад
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="text-center">
          <Link href="/" data-testid="link-home">
            <Button variant="ghost">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Към началната страница
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
